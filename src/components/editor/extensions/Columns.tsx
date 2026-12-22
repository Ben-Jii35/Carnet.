import { createBlockMarkdownSpec, mergeAttributes, Node, type Editor, type JSONContent } from "@tiptap/core";
import type { Node as PMNode, Slice as PMSlice } from "@tiptap/pm/model";
import { Fragment, Slice } from "@tiptap/pm/model";
import { NodeSelection, Plugin, TextSelection, type EditorState, type Selection, type Transaction } from "@tiptap/pm/state";
import { ReplaceAroundStep } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { t } from "../../../i18n";
import { Icon } from "../../common/Icon";

export const MAX_COLUMNS = 4;
/** Part minimale d'une colonne, par rapport aux deux colonnes que l'on redimensionne. */
const MIN_SHARE = 0.15;

const round = (n: number) => Math.round(n * 100) / 100;
const readWidth = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 1;
};

function widthsOf(columns: PMNode): number[] {
  const out: number[] = [];
  columns.forEach((c) => out.push(readWidth(c.attrs.width)));
  return out;
}

const template = (widths: number[]) => widths.map((w) => `minmax(0, ${w}fr)`).join(" ");

/** Nouvelles largeurs quand le bord entre les colonnes `i` et `i + 1` bouge de `delta` (part de leur largeur commune). */
export function resized(widths: number[], i: number, delta: number): number[] {
  const sum = widths[i] + widths[i + 1];
  const left = Math.min(1 - MIN_SHARE, Math.max(MIN_SHARE, widths[i] / sum + delta)) * sum;
  return widths.map((w, k) => (k === i ? round(left) : k === i + 1 ? round(sum - left) : w));
}

function setWidths(tr: Transaction, pos: number, widths: number[]) {
  let at = pos + 1;
  tr.doc.nodeAt(pos)?.forEach((c, _o, i) => {
    if (readWidth(c.attrs.width) !== widths[i]) tr.setNodeMarkup(at, undefined, { ...c.attrs, width: widths[i] });
    at += c.nodeSize;
  });
}

/** Position de la colonne qui contient directement ou non `sel`, ou `null`. Les colonnes sont toujours au premier niveau. */
function columnAt(sel: Selection): { pos: number; node: PMNode; index: number; columns: PMNode; columnsPos: number } | null {
  const { $from } = sel;
  if ($from.depth < 2 || $from.node(1).type.name !== "columns") return null;
  return { pos: $from.before(2), node: $from.node(2), index: $from.index(1), columns: $from.node(1), columnsPos: $from.before(1) };
}

const isBlank = (n: PMNode) => n.childCount === 1 && n.firstChild!.isTextblock && n.firstChild!.content.size === 0;

/** Retire le cadre des colonnes en gardant tous les blocs, dans l'ordre, les uns sous les autres. */
function unwrap(tr: Transaction, pos: number) {
  const columns = tr.doc.nodeAt(pos);
  if (columns?.type.name !== "columns") return;
  // De la fin vers le début : les positions précédentes restent justes, et le curseur suit son bloc.
  let end = pos + columns.nodeSize - 1;
  for (let i = columns.childCount - 1; i > 0; i--) {
    end -= columns.child(i).nodeSize;
    tr.join(end);
  }
  const size = tr.doc.nodeAt(pos)!.nodeSize;
  tr.step(new ReplaceAroundStep(pos, pos + size, pos + 2, pos + size - 2, Slice.empty, 0, true));
}

/** Contenu JSON d'une sélection : une seule colonne n'a plus lieu d'être, on n'en garde que les blocs. */
export function unwrapSingleColumns(content: JSONContent[]): JSONContent[] {
  return content.flatMap((n) => (n.type === "columns" && (n.content?.length ?? 0) < 2 ? (n.content?.[0]?.content ?? []) : [n]));
}

function addColumn(editor: Editor, pos: number) {
  const { tr, schema } = editor.state;
  const columns = tr.doc.nodeAt(pos);
  if (!columns || columns.childCount >= MAX_COLUMNS) return;
  const end = pos + columns.nodeSize - 1;
  tr.insert(end, schema.nodes.column.createAndFill()!);
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 2)).scrollIntoView());
  editor.view.focus();
}

function ColumnsView({ node, editor, getPos }: ReactNodeViewProps) {
  const [draft, setDraft] = useState<number[] | null>(null);
  const drag = useRef<{ i: number; x: number; span: number; widths: number[] } | null>(null);
  const widths = widthsOf(node as PMNode);
  const pos = () => getPos() as number;

  const start = (e: PointerEvent<HTMLElement>) => {
    const grid = e.target as HTMLElement;
    // L'espace entre deux colonnes appartient à la grille elle-même.
    if (!editor.isEditable || e.button !== 0 || !grid.matches("[data-node-view-content-react]")) return;
    const cols = Array.from(grid.children).map((c) => c.getBoundingClientRect());
    const i = cols.findIndex((r, k) => k < cols.length - 1 && e.clientX >= r.right - 1 && e.clientX <= cols[k + 1].left + 1);
    // Sur un écran étroit les colonnes sont empilées : rien à redimensionner.
    if (i < 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { i, x: e.clientX, span: cols[i].width + cols[i + 1].width, widths };
    setDraft(widths);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (d) setDraft(resized(d.widths, d.i, (e.clientX - d.x) / d.span));
  };
  const stop = (keep: boolean) => {
    if (keep && drag.current && draft) {
      const tr = editor.state.tr;
      setWidths(tr, pos(), draft);
      if (tr.docChanged) editor.view.dispatch(tr);
    }
    drag.current = null;
    setDraft(null);
  };

  return (
    <NodeViewWrapper
      className={`columns-block${draft ? " resizing" : ""}`}
      style={{ "--cols": template(draft ?? widths) } as CSSProperties}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={() => stop(true)}
      onPointerCancel={() => stop(false)}
    >
      <NodeViewContent className="columns-content" />
      {editor.isEditable && (
        <div className="columns-tools" contentEditable={false}>
          <button type="button" disabled={widths.length >= MAX_COLUMNS} title={t("Ajouter une colonne")} aria-label={t("Ajouter une colonne")} onClick={() => addColumn(editor, pos())}>
            <Icon name="plus" size={14} />
          </button>
          <button
            type="button"
            disabled={widths.every((w) => w === widths[0])}
            title={t("Colonnes de même largeur")}
            aria-label={t("Colonnes de même largeur")}
            onClick={() => {
              const tr = editor.state.tr;
              setWidths(tr, pos(), widths.map(() => 1));
              editor.view.dispatch(tr);
            }}
          >
            <Icon name="columns" size={14} />
          </button>
          <button
            type="button"
            title={t("Remettre les blocs les uns sous les autres")}
            aria-label={t("Remettre les blocs les uns sous les autres")}
            onClick={() => {
              const tr = editor.state.tr;
              unwrap(tr, pos());
              editor.view.dispatch(tr);
              editor.view.focus();
            }}
          >
            <Icon name="unwrap" size={14} />
          </button>
        </div>
      )}
    </NodeViewWrapper>
  );
}

/* ---------- Glisser un bloc à droite d'un autre ---------- */

export interface SideTarget {
  /** Bloc de premier niveau visé. */
  pos: number;
  /** Rang de la nouvelle colonne si le bloc visé est déjà en colonnes. */
  index: number | null;
}

/** Transaction qui place `content` à droite du bloc visé. `remove` retire le bloc d'origine (déplacement). */
export function dropBeside(state: EditorState, target: SideTarget, content: Fragment, remove?: (tr: Transaction) => void): Transaction | null {
  const { columns, column } = state.schema.nodes;
  const block = state.doc.nodeAt(target.pos);
  if (!block || !content.childCount || !column.validContent(content)) return null;
  const tr = state.tr;
  const added = column.create(null, content);
  if (target.index !== null) {
    if (block.type !== columns || block.childCount >= MAX_COLUMNS) return null;
    let at = target.pos + 1;
    for (let i = 0; i < target.index; i++) at += block.child(i).nodeSize;
    // Insérer avant de retirer : la colonne d'origine peut être dans ce même bloc.
    tr.insert(at, added);
    const map = tr.mapping.maps.length;
    remove?.(tr);
    at = tr.mapping.slice(map).map(at, 1);
    return tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1)));
  }
  if (!column.validContent(Fragment.from(block))) return null;
  remove?.(tr);
  const { pos, deleted } = tr.mapping.mapResult(target.pos, 1);
  if (deleted || !tr.doc.nodeAt(pos)?.eq(block)) return null;
  tr.replaceWith(pos, pos + block.nodeSize, columns.create(null, [column.create(null, block), added]));
  return tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1 + block.nodeSize + 2 + 1)));
}

type Dragging = { slice: PMSlice; node?: NodeSelection } | null;

/** Bloc à côté duquel le pointeur dépose, et place du trait repère. */
function sideTarget(view: EditorView, e: DragEvent): (SideTarget & { x: number; top: number; bottom: number }) | null {
  const dragging = view.dragging as Dragging;
  if (!view.editable || !dragging || dragging.slice.openStart || dragging.slice.openEnd) return null;
  const { content } = dragging.slice;
  if (!content.childCount || !view.state.schema.nodes.column.validContent(content)) return null;
  const moved = dragging.node ?? view.state.selection;
  let hit: ReturnType<typeof sideTarget> = null;
  view.state.doc.forEach((node, pos) => {
    const dom = hit ? null : view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement)) return;
    const box = dom.getBoundingClientRect();
    if (e.clientY < box.top || e.clientY > box.bottom) return;
    const line = { pos, top: box.top, bottom: box.bottom };
    if (node.type.name === "columns") {
      if (node.childCount >= MAX_COLUMNS) return;
      const cols = Array.from(dom.querySelectorAll(":scope > .columns-content > * > *")).map((c) => c.getBoundingClientRect());
      // Écran étroit : colonnes empilées.
      if (cols.length !== node.childCount || cols[1]?.left < cols[0]?.right) return;
      const i = cols.findIndex((r, k) => e.clientX >= r.right - 12 && e.clientX <= (cols[k + 1]?.left ?? Infinity));
      if (i >= 0) hit = { ...line, index: i + 1, x: i + 1 < cols.length ? cols[i].right + 8 : cols[i].right };
      return;
    }
    const zone = Math.min(110, box.width * 0.18);
    // Pas à côté de lui-même, ni d'une ligne vide (autant y déposer le bloc).
    if (e.clientX < box.right - zone || (pos >= moved.from && pos < moved.to) || (node.isTextblock && !node.content.size)) return;
    hit = { ...line, index: null, x: box.right };
  });
  return hit;
}

function sideDropPlugin() {
  let bar: HTMLElement | null = null;
  const hide = (view: EditorView) => {
    bar?.remove();
    bar = null;
    view.dom.classList.remove("side-drop");
  };
  return new Plugin({
    view: (view) => ({ destroy: () => hide(view) }),
    props: {
      handleDOMEvents: {
        dragover(view, e) {
          const at = sideTarget(view, e);
          if (!at) return hide(view), false;
          if (!bar) {
            bar = document.body.appendChild(document.createElement("div"));
            bar.className = "side-drop-bar";
          }
          // Masque le trait horizontal habituel.
          view.dom.classList.add("side-drop");
          Object.assign(bar.style, { left: `${at.x - 1}px`, top: `${at.top}px`, height: `${at.bottom - at.top}px` });
          return false;
        },
        dragleave: (view, e) => (view.dom.contains(e.relatedTarget as globalThis.Node | null) || hide(view), false),
        dragend: (view) => (hide(view), false),
        drop: (view) => (setTimeout(() => hide(view)), false),
      },
      handleDrop(view, event, slice, moved) {
        const at = sideTarget(view, event);
        if (!at) return false;
        const source = (view.dragging as Dragging)?.node;
        const tr = dropBeside(view.state, at, slice.content, moved ? (tr) => {
          const { from, to } = source ?? view.state.selection;
          tr.delete(tr.mapping.map(from, 1), tr.mapping.map(to, -1));
        } : undefined);
        if (!tr) return false;
        view.focus();
        view.dispatch(tr.setMeta("uiEvent", "drop"));
        return true;
      },
    },
  });
}

/** Après chaque changement : une colonne vidée par un déplacement disparaît, et une colonne seule redevient des blocs normaux. */
function tidyPlugin() {
  let current: EditorView | null = null;
  return new Plugin({
    view(view) {
      current = view;
      return {};
    },
    appendTransaction(trs, oldState, state) {
      if (!trs.some((x) => x.docChanged)) return null;
      const tr = state.tr;
      if (trs.some((x) => x.getMeta("uiEvent") === "drop")) {
        const from = columnAt((current?.dragging as Dragging)?.node ?? oldState.selection);
        if (from) {
          const pos = trs.reduce((p, x) => x.mapping.map(p, 1), from.pos);
          const node = tr.doc.nodeAt(pos);
          const parent = tr.doc.resolve(pos).parent;
          if (node?.type.name === "column" && isBlank(node) && !isBlank(from.node) && parent.childCount > 1) tr.delete(pos, pos + node.nodeSize);
        }
      }
      const alone: number[] = [];
      tr.doc.forEach((n, pos) => n.type.name === "columns" && n.childCount < 2 && alone.unshift(pos));
      for (const pos of alone) unwrap(tr, pos);
      return tr.docChanged ? tr : null;
    },
  });
}

/* ---------- Nœuds ---------- */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    columns: {
      /** Met le bloc du curseur dans la première de `count` colonnes. */
      setColumns: (count: number) => ReturnType;
    };
  }
}

/** Page : des blocs, et des colonnes au premier niveau seulement (pas de colonnes dans des colonnes, une liste ou un tableau). */
export const PageDocument = Node.create({
  name: "doc",
  topNode: true,
  content: "(block | columns)+",
  renderMarkdown: (node, h) => (node.content ? h.renderChildren(node.content, "\n\n") : ""),
});

export const Column = Node.create({
  name: "column",
  content: "block+",
  isolating: true,
  selectable: false,
  addAttributes() {
    return {
      /** Largeur relative aux autres colonnes (1 = part égale). */
      width: {
        default: 1,
        parseHTML: (el) => readWidth(el.getAttribute("data-width")),
        renderHTML: (a) => (a.width === 1 ? {} : { "data-width": a.width }),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-type="column"]' }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-type": "column" }), 0],
  ...createBlockMarkdownSpec({
    nodeName: "column",
    parseAttributes: (s) => ({ width: readWidth(/width="?([\d.]+)/.exec(s)?.[1]) }),
    serializeAttributes: (a) => (readWidth(a.width) === 1 ? "" : `width="${a.width}"`),
  }),
  parseMarkdown: (token, h) => {
    const content = h.parseChildren(token.tokens ?? []);
    return h.createNode("column", token.attributes, content.length ? content : [{ type: "paragraph" }]);
  },
});

/** Blocs côte à côte. */
export const Columns = Node.create({
  name: "columns",
  // « column+ » et non deux au minimum : une sélection copiée peut n'en contenir qu'une. `tidyPlugin` la défait.
  content: "column+",
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-type="columns"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-type": "columns", style: `--cols: ${template(widthsOf(node))}` }), 0],
  addNodeView() {
    return ReactNodeViewRenderer(ColumnsView);
  },
  addCommands() {
    return {
      setColumns:
        (count) =>
        ({ tr, dispatch }) => {
          const { $from } = tr.selection;
          const { columns, column } = tr.doc.type.schema.nodes;
          const block = $from.depth ? $from.node(1) : null;
          if (!block || !column.validContent(Fragment.from(block))) return false;
          if (!dispatch) return true;
          const pos = $from.before(1);
          const blank = block.isTextblock && !block.content.size;
          const rest = Array.from({ length: count - 1 }, () => column.createAndFill()!);
          tr.replaceWith(pos, pos + block.nodeSize, columns.create(null, [column.create(null, block), ...rest]));
          // Bloc déjà rempli : il va à gauche et on écrit à sa droite.
          tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 2 + (blank ? 0 : block.nodeSize + 2))));
          return true;
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { selection, tr } = editor.state;
        const at = columnAt(selection);
        if (!at || !selection.empty || selection.$from.depth !== 3 || selection.$from.parentOffset || selection.$from.index(2)) return false;
        // Début d'une colonne remplie : rien à fusionner. Colonne vide : on la retire.
        if (!isBlank(at.node)) return selection.$from.parent.type.name === "paragraph";
        tr.delete(at.pos, at.pos + at.node.nodeSize);
        const near = at.index ? TextSelection.near(tr.doc.resolve(at.pos - 1), -1) : TextSelection.near(tr.doc.resolve(at.pos + 1));
        editor.view.dispatch(tr.setSelection(near).scrollIntoView());
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    return [tidyPlugin(), sideDropPlugin()];
  },
  ...createBlockMarkdownSpec({ nodeName: "columns" }),
});
