// Ce qui a changé entre une version et la page d'aujourd'hui. Chaque sorte de page devient une suite de
// lignes de texte : on compare les lignes, puis les mots de celles qui ont été retouchées.
import type { Database, PageKind } from "../../api/types";
import { t } from "../../i18n";
import { normalizeCode } from "../code/model";
import { cellText } from "../database/logic";
import { normalize, toMarkdownList } from "../mindmap/model";

export type Piece = { text: string; change?: "add" | "del" };
export type Line = { change?: "add" | "del"; pieces: Piece[] };

interface PMNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
}

const NAMES: Record<string, string> = {
  image: t("Image"), fileBlock: t("Fichier"), pdfBlock: "PDF", databaseBlock: t("Base de données"), canvasBlock: t("Dessin"), embed: t("Intégration"),
  horizontalRule: "———", tableOfContents: t("Table des matières"),
};
const inline = (n: PMNode): string => (n.type === "text" ? (n.text ?? "") : n.type === "hardBreak" ? " " : n.type === "pageLink" ? String(n.attrs?.label ?? "") : n.attrs?.latex ? String(n.attrs.latex) : (n.content ?? []).map(inline).join(""));

/** Une ligne par paragraphe, titre, élément de liste ou rangée de tableau. */
function docLines(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (n: PMNode, prefix = "") => {
    const kids = n.content ?? [];
    switch (n.type) {
      case "heading":
        return void out.push(`${"#".repeat(Number(n.attrs?.level) || 1)} ${inline(n)}`);
      case "paragraph":
      case "detailsSummary":
      case "blockMath":
        return void (inline(n).trim() && out.push(prefix + inline(n)));
      case "codeBlock":
        return void out.push(...inline(n).split("\n"));
      case "listItem":
      case "taskItem": {
        const mark = n.type === "taskItem" ? (n.attrs?.checked ? "☑ " : "☐ ") : "• ";
        return kids.forEach((k, i) => walk(k, i ? prefix : prefix + mark));
      }
      case "tableRow":
        return void out.push(kids.map((c) => (c.content ?? []).map(inline).join(" ")).join(" | "));
    }
    if (n.type && NAMES[n.type]) return void out.push([NAMES[n.type], String(n.attrs?.name ?? n.attrs?.label ?? n.attrs?.alt ?? n.attrs?.url ?? "")].filter(Boolean).join(" : "));
    kids.forEach((k) => walk(k, prefix));
  };
  walk((doc ?? {}) as PMNode);
  return out;
}

/** État d'une base gardé dans l'historique. */
export interface DatabaseState {
  properties: Database["properties"];
  views: Database["views"];
  rows: { id: string; title: string; position: number; values: Record<string, unknown> }[];
}

/** La version d'une base, dans la forme que lisent les vues. */
export const asDatabase = (s: DatabaseState): Database =>
  ({ page: { id: "", title: "" }, properties: s.properties, views: s.views, rows: [...s.rows].sort((a, b) => a.position - b.position).map((r) => ({ page: { id: r.id, title: r.title, position: r.position }, values: r.values })) }) as unknown as Database;

/** `null` : cette sorte de page ne se compare pas en texte (un dessin). */
export function linesOf(kind: PageKind, data: unknown, titles?: Map<string, string>): string[] | null {
  if (kind === "document") return docLines(data);
  if (kind === "mindmap") return toMarkdownList(normalize(data).root, true).split("\n");
  if (kind === "code") return normalizeCode(data).files.flatMap((f) => [`— ${f.path}`, ...(f.base64 ? [] : f.content.split("\n"))]);
  if (kind === "database") {
    const db = asDatabase(data as DatabaseState);
    const stored = db.properties.filter((p) => !["formula", "reverse", "rollup", "created", "modified"].includes(p.type));
    return [
      `${t("Colonnes")} : ${db.properties.map((p) => p.name).join(", ")}`,
      ...db.rows.map((r) => [r.page.title.trim() || t("Sans titre"), ...stored.map((p) => [p.name, cellText(db, r, p, titles)] as const).filter(([, v]) => v).map(([n, v]) => `${n} : ${v}`)].join(" · ")),
    ];
  }
  return null;
}

/** Cases d'un tableau de comparaison au-delà desquelles on renonce au détail. */
const MAX_CELLS = 4_000_000;

/** Plus longue suite commune : pour chaque élément, gardé, retiré de `a` ou ajouté par `b`. */
function compare<T>(a: T[], b: T[], same: (x: T, y: T) => boolean): { change?: "add" | "del"; item: T }[] {
  let start = 0;
  while (start < a.length && start < b.length && same(a[start], b[start])) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && same(a[a.length - 1 - end], b[b.length - 1 - end])) end++;
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  const middle: { change?: "add" | "del"; item: T }[] = [];
  if (x.length * y.length > MAX_CELLS) middle.push(...x.map((item) => ({ change: "del" as const, item })), ...y.map((item) => ({ change: "add" as const, item })));
  else {
    const w = y.length + 1;
    const len = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) len[i * w + j] = same(x[i], y[j]) ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && same(x[i], y[j])) middle.push({ item: y[j++] }), i++;
      else if (j >= y.length || (i < x.length && len[(i + 1) * w + j] >= len[i * w + j + 1])) middle.push({ change: "del", item: x[i++] });
      else middle.push({ change: "add", item: y[j++] });
    }
  }
  return [...a.slice(0, start).map((item) => ({ item })), ...middle, ...b.slice(b.length - end).map((item) => ({ item }))];
}

const words = (s: string) => s.match(/[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]/gu) ?? [];
const join = (parts: { change?: "add" | "del"; item: string }[]): Piece[] =>
  parts.reduce<Piece[]>((out, { change, item }) => {
    const last = out[out.length - 1];
    if (last && last.change === change) last.text += item;
    else out.push(change ? { text: item, change } : { text: item });
    return out;
  }, []);

/** Une ligne retirée puis une ajoutée qui se ressemblent : c'est la même, retouchée. */
function retouched(before: string, after: string): Piece[] | null {
  const parts = compare(words(before), words(after), (x, y) => x === y);
  const kept = parts.filter((p) => !p.change && p.item.trim()).reduce((n, p) => n + p.item.length, 0);
  return kept * 2 >= Math.min(before.replace(/\s/g, "").length, after.replace(/\s/g, "").length) ? join(parts) : null;
}

export function diffLines(before: string[], after: string[]): Line[] {
  const raw = compare(before, after, (x, y) => x === y);
  const out: Line[] = [];
  for (let i = 0; i < raw.length; ) {
    if (!raw[i].change) {
      out.push({ pieces: [{ text: raw[i++].item }] });
      continue;
    }
    const dels: string[] = [];
    const adds: string[] = [];
    for (; i < raw.length && raw[i].change; i++) (raw[i].change === "del" ? dels : adds).push(raw[i].item);
    // Chaque ligne retirée cherche, dans l'ordre, celle qu'elle est devenue.
    let from = 0;
    for (const d of dels) {
      let hit = -1;
      let pieces: Piece[] | null = null;
      for (let k = from; k < Math.min(adds.length, from + 8) && !pieces; k++) if ((pieces = retouched(d, adds[k]))) hit = k;
      if (!pieces) {
        out.push({ change: "del", pieces: [{ text: d, change: "del" }] });
        continue;
      }
      adds.slice(from, hit).forEach((a) => out.push({ change: "add", pieces: [{ text: a, change: "add" }] }));
      out.push({ pieces });
      from = hit + 1;
    }
    adds.slice(from).forEach((a) => out.push({ change: "add", pieces: [{ text: a, change: "add" }] }));
  }
  return out;
}

export const isChanged = (l: Line) => !!l.change || l.pieces.some((p) => p.change);
