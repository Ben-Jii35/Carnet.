// Modifications de page demandées par l'IA : lecture des balises `<edit>` de sa réponse, puis
// application en une seule transaction (un seul Ctrl Z annule tout).
import type { Editor, JSONContent } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import { linkWikiRefs } from "../../stores/importLinks";
import { markdownToDoc } from "../editor/markdown";

/** Numéros de blocs à partir de 1, tels qu'envoyés au modèle ; `after: 0` = début de page. */
export type PageEdit =
  | { op: "replace"; block: number; to: number; markdown: string }
  /** Remplace un passage exact du bloc, sans toucher au reste ni à sa mise en forme. */
  | { op: "text"; block: number; find: string; put: string }
  | { op: "insert"; after: number; markdown: string }
  | { op: "delete"; block: number; to: number }
  | { op: "move"; block: number; to: number; after: number }
  | { op: "title"; title: string };

export interface Reply {
  /** Ce qui s'affiche dans la conversation (sans les balises). */
  text: string;
  edits: PageEdit[];
  /** Une balise n'est pas refermée : réponse en cours, ou coupée. */
  open: boolean;
  /** Balises illisibles, ignorées. */
  invalid: number;
}

function readEdit(attrs: string, body: string): PageEdit | null {
  const a: Record<string, string> = {};
  for (const m of attrs.matchAll(/(\w+)\s*=\s*["']?([^"'\s>/]+)/g)) a[m[1].toLowerCase()] = m[2];
  const num = (v: string | undefined) => (v !== undefined && /^\d+$/.test(v) ? Number(v) : null);
  const block = num(a.block);
  const to = a.to === undefined ? block : num(a.to);
  const after = num(a.after);
  const range = block !== null && to !== null && block >= 1 && to >= block ? { block, to } : null;
  // Certains modèles entourent tout le contenu d'un bloc ```markdown, ou recopient « [3] ».
  const fenced = /^\s*```(?:markdown|md)\s*\n([\s\S]*?)\n```\s*$/.exec(body);
  let markdown = (fenced ? fenced[1] : body).replace(/^\s*\n/, "").trimEnd();
  if (block !== null && markdown.startsWith(`[${block}] `)) markdown = markdown.slice(`[${block}] `.length);
  switch (a.op) {
    case "replace":
      return range && markdown.trim() ? { op: "replace", ...range, markdown } : null;
    case "text": {
      const m = /<find>([\s\S]*?)<\/find>\s*<put>([\s\S]*?)<\/put>/.exec(body);
      return block && m?.[1].trim() ? { op: "text", block, find: m[1], put: m[2].replace(/\s*\n\s*/g, " ") } : null;
    }
    case "insert":
      return after !== null && markdown.trim() ? { op: "insert", after, markdown } : null;
    case "delete":
      return range && { op: "delete", ...range };
    case "move":
      return range && after !== null ? { op: "move", ...range, after } : null;
    case "title": {
      const title = body.replace(/\s+/g, " ").trim();
      return title ? { op: "title", title } : null;
    }
    default:
      return null;
  }
}

/** Sépare le texte et les modifications. Fonctionne aussi sur une réponse en cours d'arrivée. */
export function parseReply(raw: string): Reply {
  // Réflexion écrite en clair par certains modèles locaux.
  const src = raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
  const edits: PageEdit[] = [];
  let text = "";
  let invalid = 0;
  let open = false;
  let at = 0;
  for (;;) {
    const start = src.slice(at).search(/<edit\b/);
    if (start < 0) {
      // Début de balise encore incomplet (« <ed ») : pas affiché.
      text += src.slice(at).replace(/<(e(d(i(t)?)?)?)?$/, "");
      break;
    }
    text += src.slice(at, at + start);
    const tagAt = at + start;
    const tagEnd = src.indexOf(">", tagAt);
    if (tagEnd < 0) {
      open = true;
      break;
    }
    const attrs = src.slice(tagAt + 5, tagEnd);
    let body = "";
    at = tagEnd + 1;
    if (!attrs.trimEnd().endsWith("/")) {
      const close = src.indexOf("</edit>", at);
      if (close < 0) {
        open = true;
        break;
      }
      body = src.slice(at, close);
      at = close + "</edit>".length;
    }
    const e = readEdit(attrs, body);
    if (e) edits.push(e);
    else invalid++;
  }
  return { text: text.replace(/\n{3,}/g, "\n\n").trim(), edits, open, invalid };
}

/** Blocs sans équivalent Markdown : les réécrire les perdrait. Même liste que `page_blocks.rs`. */
const PROTECTED = new Set(["image", "fileBlock", "pdfBlock", "databaseBlock", "embed", "details", "tableOfContents", "columns"]);

function isProtected(node: PMNode): boolean {
  let found = PROTECTED.has(node.type.name);
  node.descendants((n) => {
    if (PROTECTED.has(n.type.name)) found = true;
    return !found;
  });
  return found;
}

/**
 * Retire du contenu écrit par le modèle ce qui chargerait une adresse distante à l'affichage
 * (image, contenu intégré) ou viserait un fichier : une adresse web devient un simple lien.
 */
function withoutRemote(n: JSONContent): JSONContent[] {
  if (n.type && ["image", "fileBlock", "pdfBlock", "databaseBlock", "embed"].includes(n.type)) {
    const url = String(n.attrs?.src ?? n.attrs?.url ?? "");
    if (!/^https?:/i.test(url)) return [];
    return [{ type: "paragraph", content: [{ type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] }] }];
  }
  if (!n.content) return [n];
  const content = n.content.flatMap(withoutRemote);
  return n.content.length && !content.length ? [] : [{ ...n, content }];
}

/** Place d'un passage dans un bloc (relative à son début). `null` s'il est absent ou présent plusieurs fois. */
function locate(block: PMNode, find: string): { from: number; to: number } | null {
  const hits: number[] = [];
  const scan = (n: PMNode, contentStart: number) => {
    // Un caractère par position : liens de page et retours à la ligne comptent pour un.
    const text = n.textBetween(0, n.content.size, undefined, "\ufffc");
    for (let i = text.indexOf(find); i >= 0; i = text.indexOf(find, i + 1)) hits.push(contentStart + i);
  };
  if (block.isTextblock) scan(block, 1);
  else block.descendants((n, pos) => (n.isTextblock ? (scan(n, pos + 2), false) : true));
  return hits.length === 1 ? { from: hits[0], to: hits[0] + find.length } : null;
}

/**
 * Pour chaque bloc de `a`, sa place dans `b`, ou -1 s'il a changé ou disparu. Les objets ne sont
 * plus les mêmes : on compare les contenus, dans l'ordre (plus longue suite commune), pour ne pas
 * confondre deux blocs identiques.
 */
export function alignBlocks(a: PMNode, b: PMNode): number[] {
  const out = new Array<number>(a.childCount).fill(-1);
  let start = 0;
  let endA = a.childCount;
  let endB = b.childCount;
  while (start < endA && start < endB && a.child(start).eq(b.child(start))) {
    out[start] = start;
    start++;
  }
  while (endA > start && endB > start && a.child(endA - 1).eq(b.child(endB - 1))) out[--endA] = --endB;
  const rows = endA - start;
  const cols = endB - start;
  if (!rows || !cols) return out;
  const best = Array.from({ length: rows + 1 }, () => new Uint32Array(cols + 1));
  const eq = (i: number, j: number) => a.child(start + i).eq(b.child(start + j));
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) best[i][j] = eq(i, j) ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  }
  for (let i = 0, j = 0; i < rows && j < cols; ) {
    if (eq(i, j)) out[start + i++] = start + j++;
    else if (best[i + 1][j] >= best[i][j + 1]) i++;
    else j++;
  }
  return out;
}

export interface ApplyResult {
  applied: number;
  /** Modifications impossibles : bloc inconnu, protégé, ou changé entre-temps. */
  skipped: number;
}

/**
 * Applique `edits` à la page. `seen` est le document tel que le modèle l'a vu ; les blocs que
 * l'utilisateur a modifiés depuis sont laissés tels quels.
 */
export function applyEdits(
  editor: Editor,
  seenDoc: PMNode,
  edits: PageEdit[],
  resolve: (title: string) => { id: string; title: string } | null = () => null,
): ApplyResult {
  const { schema, doc } = editor.state;
  // Page quittée puis rouverte : l'éditeur a changé, et son schéma avec lui.
  const reopened = seenDoc.type.schema !== schema;
  const seen = reopened ? schema.nodeFromJSON(seenDoc.toJSON()) : seenDoc;
  // Position actuelle de chaque bloc vu. ProseMirror garde le même objet pour un bloc intact.
  const spans: ({ from: number; to: number } | null)[] = [];
  const now: { node: PMNode; from: number }[] = [];
  doc.forEach((node, from) => now.push({ node, from }));
  const same = doc.eq(seen);
  const aligned = reopened && !same ? alignBlocks(seen, doc) : null;
  const taken = new Set<number>();
  seen.forEach((node, _pos, i) => {
    const j = same ? i : aligned ? aligned[i] : now.findIndex((n, k) => n.node === node && !taken.has(k));
    if (j < 0) return void spans.push(null);
    taken.add(j);
    spans.push({ from: now[j].from, to: now[j].from + node.nodeSize });
  });

  const tr = editor.state.tr;
  const used = new Set<number>();
  /** Passages déjà corrigés : plusieurs par bloc sont permis, sans chevauchement. */
  const passages: { block: number; from: number; to: number }[] = [];
  /** Étendue des blocs `block` à `to`, s'ils sont intacts, toujours côte à côte et pas déjà visés. */
  const range = (block: number, to: number) => {
    let end: number | null = null;
    for (let i = block; i <= to; i++) {
      const s = spans[i - 1];
      if (!s || used.has(i) || passages.some((p) => p.block === i) || (end !== null && s.from !== end)) return null;
      end = s.to;
    }
    return end === null ? null : { from: spans[block - 1]!.from, to: end };
  };
  const take = (block: number, to: number) => {
    for (let i = block; i <= to; i++) used.add(i);
  };
  const afterPos = (after: number) => (after === 0 ? 0 : (spans[after - 1]?.to ?? null));
  // Les positions d'origine suivent les changements déjà faits dans la transaction.
  const start = (p: number) => tr.mapping.map(p, 1);
  const end = (p: number) => tr.mapping.map(p, -1);
  const build = (markdown: string): PMNode[] => {
    const json = linkWikiRefs(markdownToDoc(markdown), resolve);
    return (json.content ?? []).flatMap(withoutRemote).map((n) => {
      const node = schema.nodeFromJSON(n);
      node.check();
      return node;
    });
  };
  const remove = (from: number, to: number) => {
    // Une page garde toujours au moins un bloc.
    if (from === 0 && to === tr.doc.content.size) tr.replaceWith(from, to, schema.nodes.paragraph.create());
    else tr.delete(from, to);
  };

  const applyOne = (e: PageEdit): boolean => {
    if (e.op === "title") return false;
    if (e.op === "insert") {
      const pos = afterPos(e.after);
      const nodes = pos === null ? [] : build(e.markdown);
      if (pos === null || !nodes.length) return false;
      tr.insert(start(pos), nodes);
      return true;
    }
    if (e.op === "text") {
      const span = spans[e.block - 1];
      const at = span && !used.has(e.block) ? locate(seen.child(e.block - 1), e.find) : null;
      if (!span || !at) return false;
      const from = span.from + at.from;
      const to = span.from + at.to;
      if (passages.some((p) => from < p.to && p.from < to)) return false;
      if (e.put) tr.insertText(e.put, start(from), end(to));
      else tr.delete(start(from), end(to));
      passages.push({ block: e.block, from, to });
      return true;
    }
    const r = range(e.block, e.to);
    if (!r) return false;
    if (e.op === "replace") {
      for (let i = e.block; i <= e.to; i++) if (isProtected(seen.child(i - 1))) return false;
      const nodes = build(e.markdown);
      if (!nodes.length) return false;
      tr.replaceWith(start(r.from), end(r.to), nodes);
    } else if (e.op === "delete") {
      remove(start(r.from), end(r.to));
    } else {
      const pos = afterPos(e.after);
      if (pos === null || (pos >= r.from && pos <= r.to)) return false;
      const nodes: PMNode[] = [];
      for (let i = e.block; i <= e.to; i++) nodes.push(seen.child(i - 1));
      tr.insert(start(pos), Fragment.from(nodes));
      remove(start(r.from), end(r.to));
    }
    take(e.block, e.to);
    return true;
  };

  let applied = 0;
  let skipped = 0;
  for (const e of edits) {
    if (e.op === "title") continue;
    let ok = false;
    try {
      ok = applyOne(e);
    } catch {
      // Contenu refusé par le schéma : la page n'a pas bougé pour cette modification.
    }
    if (ok) applied++;
    else skipped++;
  }
  if (tr.docChanged) editor.view.dispatch(closeHistory(tr));
  return { applied, skipped };
}

/** Blocs couverts par la sélection (à partir de 1), ou `null` si rien n'est sélectionné. */
export function selectedBlocks(editor: Editor): [number, number] | null {
  const { $from, $to, empty } = editor.state.selection;
  if (empty) return null;
  const last = $to.depth === 0 ? $to.index(0) : $to.index(0) + 1;
  return [$from.index(0) + 1, Math.max(last, $from.index(0) + 1)];
}
