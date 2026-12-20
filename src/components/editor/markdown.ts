import { Editor, type JSONContent } from "@tiptap/core";
import { buildExtensions } from "./extensions";

/** Conversions sans interface entre le document TipTap et le Markdown. */
function headless(content?: JSONContent) {
  return new Editor({ extensions: buildExtensions(), content: content ?? "" });
}

export function docToMarkdown(doc: unknown): string {
  const ed = headless(doc as JSONContent);
  try {
    return ed.getMarkdown();
  } finally {
    ed.destroy();
  }
}

export function markdownToDoc(markdown: string): JSONContent {
  const ed = headless();
  try {
    return ed.markdown!.parse(markdown);
  } finally {
    ed.destroy();
  }
}

/** Heuristique : un texte collé sans HTML ressemble-t-il à du Markdown (titres, listes, code…) ? */
export function looksLikeMarkdown(text: string): boolean {
  const lines = text.split(/\r?\n/);
  const inline = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\n]+\))/;
  if (lines.length < 2) return inline.test(text) || /^\s{0,3}#{1,6}\s/.test(text);
  let hits = 0;
  for (const l of lines) {
    if (/^\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s?|```|\|.*\||- \[[ xX]\]\s|---\s*$)/.test(l)) hits++;
  }
  return hits >= 1 && (hits >= 2 || lines.length <= 3);
}
