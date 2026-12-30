// CodeMirror, aux couleurs de Carnet. Chargé seulement à l'ouverture d'un dossier de code.
import { indentWithTab } from "@codemirror/commands";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { HighlightStyle, indentUnit, LanguageDescription, syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { basicSetup } from "codemirror";
import { lang, t } from "../../i18n";

const LANGUAGES: [RegExp, () => Extension][] = [
  [/\.(html?|vue|svg|xml)$/i, () => html()],
  [/\.(css|scss|less)$/i, () => css()],
  [/\.(json|map|webmanifest)$/i, () => json()],
  [/\.(m?js|jsx|tsx?)$/i, () => javascript({ jsx: true, typescript: true })],
];

const known = (path: string) => LANGUAGES.find(([re]) => re.test(path))?.[1]();
const described = (path: string) => LanguageDescription.matchFilename(languages, path.slice(path.lastIndexOf("/") + 1));
/** « HTML », « Python »… ou texte brut. */
export const languageName = (path: string): string => described(path)?.name ?? t("Texte brut");

const language = new Compartment();
const wrapping = new Compartment();

/** Colore `path` : tout de suite pour le web, après chargement pour les autres langages (Python, SQL, Markdown…). */
export async function applyLanguage(view: EditorView, path: string, stillShown: () => boolean) {
  view.dispatch({ effects: language.reconfigure(known(path) ?? []) });
  if (known(path)) return;
  const support = await described(path)?.load();
  if (support && stillShown()) view.dispatch({ effects: language.reconfigure(support) });
}
export const setWrapping = (view: EditorView, on: boolean) => view.dispatch({ effects: wrapping.reconfigure(on ? EditorView.lineWrapping : []) });

/** Mêmes teintes que les blocs de code des pages (`--code-…`). */
const colors = HighlightStyle.define([
  { tag: [tags.comment, tags.meta, tags.processingInstruction], color: "var(--code-comment)", fontStyle: "italic" },
  { tag: [tags.keyword, tags.tagName, tags.bool, tags.null, tags.atom], color: "var(--code-keyword)" },
  { tag: [tags.string, tags.special(tags.string), tags.regexp, tags.attributeValue], color: "var(--code-string)" },
  { tag: [tags.number, tags.unit, tags.color, tags.escape], color: "var(--code-number)" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.heading, tags.className], color: "var(--code-title)" },
  { tag: [tags.typeName, tags.attributeName, tags.propertyName], color: "var(--code-type)" },
  { tag: tags.invalid, color: "var(--danger)" },
]);

const theme = EditorView.theme({
  "&": { height: "100%", fontSize: "13.5px", color: "var(--fg)", backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--mono)", lineHeight: "1.6" },
  ".cm-content": { caretColor: "var(--fg)" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--fg)" },
  ".cm-gutters": { backgroundColor: "transparent", color: "var(--fg-muted)", border: "0" },
  ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--bg-hover)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": { background: "color-mix(in srgb, var(--accent) 26%, transparent)" },
  ".cm-selectionMatch": { backgroundColor: "color-mix(in srgb, var(--accent) 16%, transparent)" },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: "var(--bg-active)", outline: "1px solid var(--border)" },
  ".cm-panels, .cm-tooltip": { backgroundColor: "var(--bg-elev)", color: "var(--fg)", border: "1px solid var(--border)" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "var(--accent-strong)", color: "var(--accent-fg)" },
  ".cm-textfield, .cm-button": { backgroundImage: "none", backgroundColor: "var(--bg)", border: "1px solid var(--border)", borderRadius: "5px" },
});

/** Libellés de la recherche de CodeMirror (Ctrl F). */
const PHRASES = {
  Find: "Rechercher", Replace: "Remplacer", next: "suivant", previous: "précédent", all: "tout", "match case": "casse", "by word": "mot entier",
  regexp: "expression régulière", replace: "remplacer", "replace all": "tout remplacer", close: "fermer", "Go to line": "Aller à la ligne", go: "aller",
};

export interface Cursor {
  line: number;
  column: number;
  /** Caractères sélectionnés. */
  selected: number;
}
export function cursorOf(state: EditorState): Cursor {
  const { head } = state.selection.main;
  const line = state.doc.lineAt(head);
  return { line: line.number, column: head - line.from + 1, selected: state.selection.ranges.reduce((n, r) => n + r.to - r.from, 0) };
}

export function createState(path: string, content: string, wrap: boolean, on: { change: (content: string) => void; cursor: (c: Cursor) => void }): EditorState {
  return EditorState.create({
    doc: content,
    extensions: [
      basicSetup,
      keymap.of([indentWithTab]),
      EditorState.tabSize.of(2),
      indentUnit.of("  "),
      wrapping.of(wrap ? EditorView.lineWrapping : []),
      theme,
      syntaxHighlighting(colors),
      lang() === "fr" ? EditorState.phrases.of(PHRASES) : [],
      EditorView.contentAttributes.of({ "aria-label": t("Code de {0}", path), spellcheck: "false" }),
      language.of(known(path) ?? []),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) on.change(u.state.doc.toString());
        if (u.docChanged || u.selectionSet) on.cursor(cursorOf(u.state));
      }),
    ],
  });
}

/** Remplace tout le texte en une étape de Ctrl Z, en ne touchant qu'à ce qui change. */
export function replaceDoc(view: EditorView, next: string) {
  const old = view.state.doc.toString();
  if (old === next) return;
  let from = 0;
  const max = Math.min(old.length, next.length);
  while (from < max && old[from] === next[from]) from++;
  let tail = 0;
  while (tail < max - from && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
  view.dispatch({ changes: { from, to: old.length - tail, insert: next.slice(from, next.length - tail) } });
}

export { EditorView };
export type { EditorState };
