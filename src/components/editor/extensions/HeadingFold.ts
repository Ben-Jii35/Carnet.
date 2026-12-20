import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { t } from "../../../i18n";

/**
 * Replier une section : un clic sur la flèche d'un titre (de premier niveau dans la page)
 * masque tout ce qui suit jusqu'au prochain titre de même niveau ou plus haut.
 * L'état est propre à la session : le document n'est pas modifié.
 */
export const foldKey = new PluginKey<Set<number>>("headingFold");

/** Positions des blocs masqués par les titres repliés `folded` (positions de début de titre). */
export function hiddenRanges(doc: PMNode, folded: Set<number>): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let level = 0; // niveau du titre replié en cours (0 = aucun)
  doc.forEach((node, offset) => {
    const isHeading = node.type.name === "heading";
    if (level && isHeading && node.attrs.level <= level) level = 0;
    if (level) out.push({ from: offset, to: offset + node.nodeSize });
    else if (isHeading && folded.has(offset)) level = node.attrs.level;
  });
  return out;
}

function decorations(state: EditorState, folded: Set<number>): DecorationSet {
  const decos: Decoration[] = [];
  state.doc.forEach((node, offset) => {
    if (node.type.name !== "heading") return;
    const closed = folded.has(offset);
    decos.push(
      Decoration.widget(
        offset + node.nodeSize - 1,
        () => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `fold-toggle${closed ? " closed" : ""}`;
          b.contentEditable = "false";
          b.dataset.foldPos = String(offset);
          b.title = closed ? t("Déplier la section") : t("Replier la section");
          b.setAttribute("aria-label", b.title);
          return b;
        },
        { side: 1, key: `fold-${offset}-${closed}`, ignoreSelection: true },
      ),
    );
    if (closed) decos.push(Decoration.node(offset, offset + node.nodeSize, { class: "is-folded" }));
  });
  for (const r of hiddenRanges(state.doc, folded)) decos.push(Decoration.node(r.from, r.to, { class: "fold-hidden" }));
  return DecorationSet.create(state.doc, decos);
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    headingFold: {
      /** Replie toutes les sections de la page. */
      foldAll: () => ReturnType;
      /** Déplie toutes les sections. */
      unfoldAll: () => ReturnType;
    };
  }
}

export const HeadingFold = Extension.create({
  name: "headingFold",
  addCommands() {
    return {
      foldAll:
        () =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(foldKey, "all");
          return true;
        },
      unfoldAll:
        () =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(foldKey, "none");
          return true;
        },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<Set<number>>({
        key: foldKey,
        state: {
          init: () => new Set(),
          apply(tr, prev, _old, state) {
            const meta = tr.getMeta(foldKey) as number | "all" | "none" | undefined;
            if (meta === "none") return new Set();
            if (meta === "all") {
              const all = new Set<number>();
              state.doc.forEach((n, o) => n.type.name === "heading" && all.add(o));
              return all;
            }
            const toggle = meta;
            let next = prev;
            if (tr.docChanged) {
              next = new Set();
              for (const p of prev) {
                const m = tr.mapping.mapResult(p, 1);
                if (!m.deleted && state.doc.nodeAt(m.pos)?.type.name === "heading") next.add(m.pos);
              }
            }
            if (toggle !== undefined) {
              next = new Set(next);
              if (next.has(toggle)) next.delete(toggle);
              else next.add(toggle);
            }
            return next;
          },
        },
        props: {
          decorations(state) {
            const folded = foldKey.getState(state);
            return folded ? decorations(state, folded) : null;
          },
          handleDOMEvents: {
            mousedown(view, event) {
              const btn = (event.target as HTMLElement | null)?.closest?.(".fold-toggle") as HTMLElement | null;
              if (!btn) return false;
              event.preventDefault();
              view.dispatch(view.state.tr.setMeta(foldKey, Number(btn.dataset.foldPos)));
              return true;
            },
          },
        },
      }),
    ];
  },
});
