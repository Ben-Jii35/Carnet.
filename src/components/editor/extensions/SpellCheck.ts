import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { create } from "zustand";
import { activeSpellLangs, checkWords, isMisspelled, useSpell } from "../../../stores/spell";

export interface SpellWord {
  from: number;
  to: number;
  word: string;
}

export const spellKey = new PluginKey<DecorationSet>("spellCheck");

/** Mot mal orthographié sur lequel on vient de faire un clic droit ; `top` et `bottom` bornent sa ligne à l'écran. */
export const useSpellMenu = create<{ target: (SpellWord & { x: number; top: number; bottom: number; view: EditorView }) | null }>(() => ({ target: null }));

const DELAY = 300;
const WORD = /[\p{L}\p{M}]+(?:['’\u2011-][\p{L}\p{M}]+)*/gu;
/** Adresses, fichiers, #étiquettes, @mentions et mots mêlés de chiffres : jamais corrigés. */
const SKIP = /(?:https?:\/\/|www\.)\S+|\S+@\S+|[#@][\p{L}\p{N}_-]+|[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+|[\p{L}\p{M}]*[\p{N}_][\p{L}\p{M}\p{N}_]*/gu;
const CAMEL = /\p{Ll}\p{Lu}/u;

const cache = new WeakMap<PMNode, SpellWord[]>();

/** Mots d'un bloc de texte ; positions relatives au début de son contenu. */
function blockWords(block: PMNode): SpellWord[] {
  const known = cache.get(block);
  if (known) return known;
  // Un caractère par position : le code et les éléments insérés sont neutralisés.
  let text = "";
  block.forEach((child) => {
    const code = child.marks.some((m) => m.type.name === "code");
    text += child.isText && !code ? child.text! : "\ufffc".repeat(child.nodeSize);
  });
  const masked = text.replace(SKIP, (s) => " ".repeat(s.length));
  const out: SpellWord[] = [];
  for (const m of masked.matchAll(WORD)) {
    const word = m[0];
    // Une lettre seule, un sigle ou un nomDeVariable n'est pas une faute.
    if (word.length < 2 || word === word.toUpperCase() || CAMEL.test(word)) continue;
    out.push({ from: m.index, to: m.index + word.length, word });
  }
  cache.set(block, out);
  return out;
}

/** Tous les mots à vérifier d'un document, hors blocs de code. */
export function documentWords(doc: PMNode): SpellWord[] {
  const out: SpellWord[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (!node.type.spec.code) for (const w of blockWords(node)) out.push({ word: w.word, from: pos + 1 + w.from, to: pos + 1 + w.to });
    return false;
  });
  return out;
}

/** Souligne les fautes avec les dictionnaires de Carnet (Paramètres → Général → Écriture). */
export const SpellCheck = Extension.create({
  name: "spellCheck",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: spellKey,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, prev) => (tr.getMeta(spellKey) as DecorationSet | undefined) ?? (tr.docChanged ? prev.map(tr.mapping, tr.doc) : prev),
        },
        props: {
          decorations: (state) => spellKey.getState(state),
          handleDOMEvents: {
            contextmenu(view, event) {
              if (!view.editable) return false;
              const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
              const hit = pos === undefined ? undefined : spellKey.getState(view.state)?.find(pos, pos)[0];
              if (!hit) return false;
              event.preventDefault();
              const word = view.state.doc.textBetween(hit.from, hit.to);
              const { top, bottom } = view.coordsAtPos(pos!);
              useSpellMenu.setState({ target: { from: hit.from, to: hit.to, word, x: event.clientX, top, bottom, view } });
              return true;
            },
          },
        },
        view(view) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          // Le mot en cours de frappe n'est souligné qu'une fois quitté.
          let typing = false;
          let destroyed = false;

          const run = async () => {
            const active = activeSpellLangs().length > 0;
            if (!active && spellKey.getState(view.state) === DecorationSet.empty) return;
            const doc = view.state.doc;
            const words = active ? documentWords(doc) : [];
            try {
              await checkWords(words.map((w) => w.word));
            } catch {
              return; // Le correcteur ne doit jamais gêner l'écriture.
            }
            // Texte modifié pendant la vérification : un autre passage est déjà prévu.
            if (destroyed || view.state.doc !== doc) return;
            const { empty, head } = view.state.selection;
            const bad = words.filter((w) => isMisspelled(w.word) && !(typing && empty && head === w.to));
            const set = DecorationSet.create(
              doc,
              bad.map((w) => Decoration.inline(w.from, w.to, { class: "spell-error" })),
            );
            view.dispatch(view.state.tr.setMeta(spellKey, set));
          };
          const schedule = (delay = DELAY) => {
            clearTimeout(timer);
            timer = setTimeout(() => void run(), delay);
          };
          const unsubscribe = useSpell.subscribe((s, prev) => {
            if (s.revision !== prev.revision) schedule(0);
          });
          schedule(0);

          return {
            update(_view, prev) {
              if (prev.doc !== view.state.doc) {
                typing = true;
                schedule();
              } else if (typing && !prev.selection.eq(view.state.selection)) {
                typing = false;
                schedule();
              }
            },
            destroy() {
              destroyed = true;
              clearTimeout(timer);
              unsubscribe();
              if (useSpellMenu.getState().target?.view === view) useSpellMenu.setState({ target: null });
            },
          };
        },
      }),
    ];
  },
});
