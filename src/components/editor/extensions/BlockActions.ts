import { Extension } from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { foldKey } from "./HeadingFold";

/** Un ou plusieurs blocs entiers qui se suivent, dans le même parent. */
export interface BlockRange {
  from: number;
  to: number;
}

export type BlockKind = "text" | "h1" | "h2" | "h3" | "bullets" | "numbers" | "tasks" | "quote" | "callout" | "code";

const LISTS: Partial<Record<BlockKind, [list: string, item: string]>> = {
  bullets: ["bulletList", "listItem"],
  numbers: ["orderedList", "listItem"],
  tasks: ["taskList", "taskItem"],
};
const LIST_NAMES = new Set(["bulletList", "orderedList", "taskList"]);
const FRAMES = new Set(["blockquote", "callout"]);
const isList = (n: PMNode) => LIST_NAMES.has(n.type.name);

/** Blocs visés par la poignée du bloc en `pos` : lui seul, ou tous ceux de la sélection s'il en fait partie. */
export function rangeAt(state: EditorState, pos: number): BlockRange | null {
  const node = pos < 0 || pos > state.doc.content.size ? null : state.doc.nodeAt(pos);
  if (!node) return null;
  const one = { from: pos, to: pos + node.nodeSize };
  const $pos = state.doc.resolve(pos);
  const start = $pos.start();
  const { from, to } = state.selection;
  if (from < start || to > $pos.end()) return one;
  const picked: BlockRange[] = [];
  $pos.parent.forEach((n, offset) => {
    const at = start + offset;
    if (at + 1 < to && at + n.nodeSize - 1 > from) picked.push({ from: at, to: at + n.nodeSize });
  });
  return picked.length > 1 && picked.some((b) => b.from === pos) ? { from: picked[0].from, to: picked[picked.length - 1].to } : one;
}

export function blocksIn(doc: PMNode, { from, to }: BlockRange): PMNode[] {
  const out: PMNode[] = [];
  doc.slice(from, to).content.forEach((n) => out.push(n));
  return out;
}

/* ---------- Transformer ---------- */

/** Type du bloc, ou `null` s'il ne se transforme pas (image, tableau, fichier…). */
export function kindOf(node: PMNode): BlockKind | null {
  switch (node.type.name) {
    case "paragraph": return "text";
    case "heading": return node.attrs.level <= 3 ? (`h${node.attrs.level}` as BlockKind) : "h3";
    case "bulletList": return "bullets";
    case "orderedList": return "numbers";
    case "taskList": return "tasks";
    case "blockquote": return "quote";
    case "callout": return "callout";
    case "codeBlock": return "code";
    default: return null;
  }
}

const children = (n: PMNode) => Array.from({ length: n.childCount }, (_, i) => n.child(i));

/** Une ligne de texte par paragraphe, sans liste ni cadre. Les autres blocs (images…) sont gardés tels quels. */
function flatten(schema: Schema, nodes: PMNode[]): PMNode[] {
  return nodes.flatMap((n) => {
    if (isList(n)) return children(n).flatMap((item) => flatten(schema, children(item)));
    if (FRAMES.has(n.type.name)) return flatten(schema, children(n));
    if (n.type.name === "codeBlock") return n.textContent.split("\n").map((l) => schema.nodes.paragraph.create(null, l ? schema.text(l) : null));
    return [n];
  });
}

/** Éléments d'une liste, sous-listes comprises, dans un autre type de liste. */
function itemsAs(schema: Schema, list: PMNode, listName: string, itemName: string): PMNode[] {
  return children(list).map((item) =>
    schema.nodes[itemName].create(
      item.type.name === itemName ? item.attrs : null,
      children(item).map((c) => (isList(c) ? schema.nodes[listName].create(null, itemsAs(schema, c, listName, itemName)) : c)),
    ),
  );
}

/** Texte brut d'une ligne ; les éléments en ligne gardent une forme lisible. */
const plain = (n: PMNode) =>
  n.textBetween(0, n.content.size, "\n", (leaf) =>
    leaf.type.name === "hardBreak" ? "\n" : leaf.type.name === "inlineMath" ? `$${leaf.attrs.latex}$` : leaf.type.name === "pageLink" ? String(leaf.attrs.label ?? "") : "");

/** Les mêmes contenus sous une autre forme. */
export function turnInto(schema: Schema, nodes: PMNode[], kind: BlockKind): PMNode[] {
  const { paragraph, heading, blockquote, callout, codeBlock } = schema.nodes;
  const list = LISTS[kind];
  if (list) {
    const items = nodes.flatMap((n) => {
      if (isList(n)) return itemsAs(schema, n, ...list);
      const out: PMNode[][] = [];
      for (const b of flatten(schema, [n])) {
        if (b.isTextblock) out.push([paragraph.create(null, b.content)]);
        else if (out.length) out[out.length - 1].push(b);
        else out.push([paragraph.create(), b]);
      }
      return out.map((content) => schema.nodes[list[1]].create(null, content));
    });
    return [schema.nodes[list[0]].create(null, items)];
  }
  if (kind === "quote" || kind === "callout") {
    const inside = nodes.flatMap((n) => (FRAMES.has(n.type.name) ? children(n) : [n]));
    return [(kind === "quote" ? blockquote : callout).create(null, inside)];
  }
  const lines = flatten(schema, nodes);
  if (kind === "code") {
    const out: PMNode[] = [];
    let text: string[] = [];
    const push = () => {
      if (text.length) out.push(codeBlock.create(null, text.join("\n") ? schema.text(text.join("\n")) : null));
      text = [];
    };
    for (const n of lines) {
      if (n.isTextblock) text.push(plain(n));
      else {
        push();
        out.push(n);
      }
    }
    push();
    return out;
  }
  return lines.map((n) => (!n.isTextblock ? n : kind === "text" ? paragraph.create(null, n.content) : heading.create({ level: Number(kind[1]) }, n.content)));
}

export function turnBlocks(state: EditorState, r: BlockRange, kind: BlockKind): Transaction {
  const out = turnInto(state.schema, blocksIn(state.doc, r), kind);
  const tr = state.tr.replaceWith(r.from, r.to, out);
  return tr.setSelection(Selection.near(tr.doc.resolve(r.from + out.reduce((s, n) => s + n.nodeSize, 0)), -1));
}

/* ---------- Ajouter, déplacer, supprimer ---------- */

/** Ligne vide au-dessus (-1) ou en dessous (+1), avec le curseur dedans. */
export function insertLine(state: EditorState, r: BlockRange, dir: -1 | 1): Transaction {
  const at = dir < 0 ? r.from : r.to;
  const tr = state.tr.insert(at, state.schema.nodes.paragraph.create());
  // Sous un titre replié, la ligne serait masquée.
  if (dir > 0 && foldKey.getState(state)?.has(r.from)) tr.setMeta(foldKey, r.from);
  return tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView();
}

export function duplicateBlocks(state: EditorState, r: BlockRange): Transaction {
  const tr = state.tr.insert(r.to, blocksIn(state.doc, r));
  return tr.setSelection(Selection.near(tr.doc.resolve(r.to + r.to - r.from), -1)).scrollIntoView();
}

/** Échange les blocs avec leur voisin. `null` en bout de page ou de colonne. */
export function moveBlocks(state: EditorState, r: BlockRange, dir: -1 | 1): Transaction | null {
  const other = dir < 0 ? state.doc.resolve(r.from).nodeBefore : state.doc.resolve(r.to).nodeAfter;
  if (!other) return null;
  // C'est le voisin qui passe de l'autre côté.
  const at = dir < 0 ? r.from - other.nodeSize : r.to;
  const tr = state.tr.delete(at, at + other.nodeSize);
  tr.insert(dir < 0 ? r.to - other.nodeSize : r.from, other);
  const end = r.to + dir * other.nodeSize;
  return tr.setSelection(Selection.near(tr.doc.resolve(end), -1)).scrollIntoView();
}

export function deleteBlocks(state: EditorState, r: BlockRange): Transaction {
  const $from = state.doc.resolve(r.from);
  const { parent } = $from;
  const tr = state.tr;
  if (r.to - r.from < parent.content.size) tr.delete(r.from, r.to);
  // Colonne déjà vide : on la retire. Sinon il reste toujours une ligne où écrire.
  else if (parent.type.name === "column" && parent.childCount === 1 && parent.firstChild!.isTextblock && !parent.firstChild!.content.size) tr.delete($from.before(), $from.after());
  else tr.replaceWith(r.from, r.to, state.schema.nodes.paragraph.create());
  return tr.setSelection(Selection.near(tr.doc.resolve(Math.min(r.from, tr.doc.content.size))));
}

/* ---------- Blocs visés par le menu ouvert ---------- */

const targetKey = new PluginKey<BlockRange | null>("blockTarget");

export const blockTarget = (state: EditorState) => targetKey.getState(state) ?? null;

/** Désigne les blocs du menu (mis en évidence, poignée figée), ou plus aucun avec `null`. */
export const setBlockTarget = (tr: Transaction, range: BlockRange | null) => tr.setMeta(targetKey, { range }).setMeta("lockDragHandle", !!range).setMeta("addToHistory", false);

export const BlockTarget = Extension.create({
  name: "blockTarget",
  addProseMirrorPlugins() {
    return [
      new Plugin<BlockRange | null>({
        key: targetKey,
        state: {
          init: () => null,
          apply(tr, prev) {
            const meta = tr.getMeta(targetKey) as { range: BlockRange | null } | undefined;
            if (meta) return meta.range;
            if (!prev || !tr.docChanged) return prev;
            const from = tr.mapping.mapResult(prev.from, 1);
            const to = tr.mapping.mapResult(prev.to, -1);
            return from.deleted || to.deleted || from.pos >= to.pos ? null : { from: from.pos, to: to.pos };
          },
        },
        props: {
          decorations(state) {
            const r = blockTarget(state);
            if (!r) return null;
            const decos: Decoration[] = [];
            let at = r.from;
            for (const n of blocksIn(state.doc, r)) {
              decos.push(Decoration.node(at, at + n.nodeSize, { class: "block-target" }));
              at += n.nodeSize;
            }
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
