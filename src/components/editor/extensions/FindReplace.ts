import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface FindState {
  query: string;
  caseSensitive: boolean;
  matches: { from: number; to: number }[];
  current: number;
}

export const findKey = new PluginKey<FindState>("findReplace");

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Sans accents, caractère par caractère (même longueur : les positions restent justes). */
const foldChars = (s: string) =>
  Array.from(s, (c) => {
    const f = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return f.length === c.length ? f : c;
  }).join("");

/** Positions des occurrences de `query` dans le texte du document (par bloc de texte). */
export function findMatches(doc: PMNode, query: string, caseSensitive = false): { from: number; to: number }[] {
  if (!query) return [];
  // Sans « Respecter la casse », les accents sont ignorés aussi (cafe trouve café).
  const re = new RegExp(escape(caseSensitive ? query : foldChars(query)), caseSensitive ? "g" : "gi");
  const out: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // Texte du bloc avec la correspondance index → position.
    let text = "";
    const map: number[] = [];
    node.forEach((child, offset) => {
      if (child.isText) {
        for (let i = 0; i < child.text!.length; i++) map.push(pos + 1 + offset + i);
        text += child.text;
      } else {
        map.push(-1);
        text += "\ufffc";
      }
    });
    if (!caseSensitive) text = foldChars(text);
    for (const m of text.matchAll(re)) {
      const a = map[m.index!];
      const b = map[m.index! + m[0].length - 1];
      if (a >= 0 && b >= 0) out.push({ from: a, to: b + 1 });
    }
    return false;
  });
  return out;
}

function compute(state: EditorState, query: string, caseSensitive: boolean, current: number): FindState {
  const matches = findMatches(state.doc, query, caseSensitive);
  return { query, caseSensitive, matches, current: matches.length ? Math.min(Math.max(current, 0), matches.length - 1) : -1 };
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    findReplace: {
      setFind: (query: string, caseSensitive?: boolean) => ReturnType;
      findStep: (dir: 1 | -1) => ReturnType;
      replaceCurrent: (text: string) => ReturnType;
      replaceAll: (text: string) => ReturnType;
    };
  }
}

/** Rechercher / remplacer dans la page (Ctrl F) : surlignage par décorations, rien n'est écrit dans le document. */
export const FindReplace = Extension.create({
  name: "findReplace",
  addCommands() {
    return {
      setFind:
        (query, caseSensitive = false) =>
        ({ tr, dispatch }) => {
          dispatch?.(tr.setMeta(findKey, { query, caseSensitive, current: 0 }));
          return true;
        },
      findStep:
        (dir) =>
        ({ state, tr, dispatch, view }) => {
          const s = findKey.getState(state);
          if (!s || !s.matches.length) return false;
          const current = (s.current + dir + s.matches.length) % s.matches.length;
          dispatch?.(tr.setMeta(findKey, { query: s.query, caseSensitive: s.caseSensitive, current }));
          requestAnimationFrame(() => {
            const m = s.matches[current];
            const dom = view.domAtPos(m.from).node;
            (dom instanceof Element ? dom : dom.parentElement)?.scrollIntoView({ block: "center", behavior: "smooth" });
          });
          return true;
        },
      replaceCurrent:
        (text) =>
        ({ state, tr, dispatch }) => {
          const s = findKey.getState(state);
          const m = s?.matches[s.current];
          if (!s || !m) return false;
          if (text) tr.insertText(text, m.from, m.to);
          else tr.delete(m.from, m.to);
          dispatch?.(tr.setMeta(findKey, { query: s.query, caseSensitive: s.caseSensitive, current: s.current }));
          return true;
        },
      replaceAll:
        (text) =>
        ({ state, tr, dispatch }) => {
          const s = findKey.getState(state);
          if (!s || !s.matches.length) return false;
          // De la fin vers le début : les positions restent valables.
          for (const m of [...s.matches].reverse()) {
            if (text) tr.insertText(text, m.from, m.to);
            else tr.delete(m.from, m.to);
          }
          dispatch?.(tr.setMeta(findKey, { query: s.query, caseSensitive: s.caseSensitive, current: 0 }));
          return true;
        },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => ({ query: "", caseSensitive: false, matches: [], current: -1 }),
          apply(tr, prev, _old, state) {
            const meta = tr.getMeta(findKey) as Partial<FindState> | undefined;
            if (meta) return compute(state, meta.query ?? "", meta.caseSensitive ?? false, meta.current ?? 0);
            if (tr.docChanged && prev.query) return compute(state, prev.query, prev.caseSensitive, prev.current);
            return prev;
          },
        },
        props: {
          decorations(state) {
            const s = findKey.getState(state);
            if (!s?.matches.length) return null;
            return DecorationSet.create(
              state.doc,
              s.matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === s.current ? "find-hit current" : "find-hit" })),
            );
          },
        },
      }),
    ];
  },
});
