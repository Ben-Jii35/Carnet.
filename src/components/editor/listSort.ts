import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";

const LISTS = ["bulletList", "orderedList", "taskList"];

/** La liste la plus proche du curseur : sa position et le nœud. */
export function listAt(state: EditorState): { pos: number; node: PMNode } | null {
  const $from = state.selection.$from;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (LISTS.includes(n.type.name)) return { pos: $from.before(d), node: n };
  }
  return null;
}

export type ListSort = "alpha" | "checkedLast";

/** Ordre des éléments : alphabétique (français, chiffres dans l'ordre naturel) ou cases cochées en bas. */
export function sortedItems(list: PMNode, mode: ListSort): PMNode[] {
  const items: PMNode[] = [];
  list.forEach((c) => items.push(c));
  const coll = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });
  const keyed = items.map((n, i) => ({ n, i }));
  keyed.sort((a, b) =>
    mode === "alpha" ? coll.compare(a.n.textContent.trim(), b.n.textContent.trim()) || a.i - b.i : Number(!!a.n.attrs.checked) - Number(!!b.n.attrs.checked) || a.i - b.i,
  );
  return keyed.map((k) => k.n);
}

/** Trie la liste sous le curseur. Renvoie null si rien à faire. */
export function sortListTr(state: EditorState, mode: ListSort): Transaction | null {
  const found = listAt(state);
  if (!found) return null;
  const items = sortedItems(found.node, mode);
  let same = true;
  found.node.forEach((c, _o, i) => {
    if (c !== items[i]) same = false;
  });
  if (same) return null;
  const { pos, node } = found;
  return state.tr.replaceWith(pos + 1, pos + node.nodeSize - 1, items);
}
