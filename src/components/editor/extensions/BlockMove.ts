import { Extension } from "@tiptap/core";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { TextSelection } from "@tiptap/pm/state";

const ITEMS = new Set(["listItem", "taskItem"]);

/** Profondeur du bloc à déplacer : l'élément de liste le plus proche, sinon le bloc de premier niveau. */
function blockDepth(state: EditorState): number {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) if (ITEMS.has($from.node(d).type.name)) return d;
  return Math.min(1, $from.depth);
}

/** Monte (-1) ou descend (+1) le bloc du curseur d'un cran. Faux en bout de liste. */
export function moveBlock(state: EditorState, dir: -1 | 1, dispatch?: (tr: Transaction) => void): boolean {
  const d = blockDepth(state);
  if (d < 1) return false;
  const { $from, from, to } = state.selection;
  const parent = $from.node(d - 1);
  const index = $from.index(d - 1);
  const sib = index + dir;
  if (sib < 0 || sib >= parent.childCount) return false;
  if (!dispatch) return true;
  const start = $from.before(d);
  const end = $from.after(d);
  const other = parent.child(sib);
  const node = parent.child(index);
  const tr = state.tr;
  if (dir < 0) {
    tr.delete(start, end).insert(start - other.nodeSize, node);
  } else {
    tr.delete(end, end + other.nodeSize).insert(start, other);
  }
  const shift = dir < 0 ? -other.nodeSize : other.nodeSize;
  tr.setSelection(TextSelection.create(tr.doc, from + shift, to + shift)).scrollIntoView();
  dispatch(tr);
  return true;
}

/** Duplique le bloc du curseur juste en dessous et y place le curseur. */
export function duplicateBlock(state: EditorState, dispatch?: (tr: Transaction) => void): boolean {
  const d = blockDepth(state);
  if (d < 1) return false;
  if (!dispatch) return true;
  const { $from, from, to } = state.selection;
  const node = $from.node(d);
  const tr = state.tr.insert($from.after(d), node);
  tr.setSelection(TextSelection.create(tr.doc, from + node.nodeSize, to + node.nodeSize)).scrollIntoView();
  dispatch(tr);
  return true;
}

/** Coche ou décoche la case la plus proche du curseur. Faux hors d'une liste de cases. */
export function toggleTask(state: EditorState, dispatch?: (tr: Transaction) => void): boolean {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d);
    if (node.type.name !== "taskItem") continue;
    if (dispatch) dispatch(state.tr.setNodeMarkup($from.before(d), undefined, { ...node.attrs, checked: !node.attrs.checked }));
    return true;
  }
  return false;
}

/** Alt ↑ / Alt ↓ : déplacer le bloc ; Ctrl Maj D : le dupliquer ; Ctrl Entrée : cocher. */
export const BlockMove = Extension.create({
  name: "blockMove",
  addKeyboardShortcuts() {
    return {
      "Alt-ArrowUp": () => moveBlock(this.editor.state, -1, this.editor.view.dispatch) || true,
      "Alt-ArrowDown": () => moveBlock(this.editor.state, 1, this.editor.view.dispatch) || true,
      "Mod-Shift-d": () => duplicateBlock(this.editor.state, this.editor.view.dispatch),
      "Mod-Enter": () => toggleTask(this.editor.state, this.editor.view.dispatch),
    };
  },
});
