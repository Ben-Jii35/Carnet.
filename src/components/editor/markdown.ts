import { Editor, type JSONContent } from "@tiptap/core";
import { buildExtensions } from "./extensions";

/** Conversions sans interface entre le document TipTap et le Markdown. */
function headless(content?: JSONContent | string) {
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

export function docToHtml(doc: unknown): string {
  const ed = headless(doc as JSONContent);
  try {
    return ed.getHTML();
  } finally {
    ed.destroy();
  }
}

/** HTML (page web, presse-papiers) → document : seuls les blocs connus de l'éditeur sont gardés. */
export function htmlToDoc(html: string): JSONContent {
  const ed = headless(html);
  try {
    return ed.getJSON();
  } finally {
    ed.destroy();
  }
}

export function markdownToDoc(markdown: string): JSONContent {
  const ed = headless();
  try {
    return admonitions(ed.markdown!.parse(markdown));
  } finally {
    ed.destroy();
  }
}

const ADMONITION: Record<string, string> = {
  note: "note", info: "note", abstract: "note", summary: "note", quote: "note", example: "note", todo: "note",
  tip: "conseil", hint: "conseil", important: "conseil", success: "conseil", check: "conseil", done: "conseil",
  warning: "attention", caution: "attention", attention: "attention", question: "attention", help: "attention",
  danger: "danger", error: "danger", bug: "danger", failure: "danger", fail: "danger",
};

/** `> [!WARNING] Titre` (Obsidian, GitHub) → encadré Carnet, au lieu d'une citation avec le marqueur en clair. */
function admonitions(node: JSONContent): JSONContent {
  const content = node.content?.map(admonitions);
  const out = content ? { ...node, content } : node;
  if (out.type !== "blockquote" || !out.content?.length) return out;
  const [first, ...rest] = out.content;
  const text = first.type === "paragraph" ? first.content?.[0] : undefined;
  const m = text?.type === "text" ? /^\[!(\w+)\][+-]?[ \t]*([^\n]*)\n?/.exec(text.text ?? "") : null;
  if (!m || !text) return out;
  const variant = ADMONITION[m[1].toLowerCase()] ?? "note";
  const remaining = (text.text ?? "").slice(m[0].length);
  const inline = [...(remaining ? [{ ...text, text: remaining }] : []), ...(first.content ?? []).slice(1)];
  const blocks: JSONContent[] = [];
  if (m[2].trim()) blocks.push({ type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: m[2].trim() }] });
  if (inline.length) blocks.push({ ...first, content: inline });
  blocks.push(...rest);
  return { type: "callout", attrs: { variant }, content: blocks.length ? blocks : [{ type: "paragraph" }] };
}

/** Heuristique : un texte collé sans HTML ressemble-t-il à du Markdown (titres, listes, code…) ? */
export function looksLikeMarkdown(text: string): boolean {
  const lines = text.split(/\r?\n/);
  const inline = /(\[\[[^\]\n]+\]\]|\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\n]+\))/;
  if (lines.length < 2) return inline.test(text) || /^\s{0,3}#{1,6}\s/.test(text);
  let hits = 0;
  for (const l of lines) {
    if (/^\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s?|```|\|.*\||- \[[ xX]\]\s|---\s*$)/.test(l)) hits++;
  }
  return hits >= 1 && (hits >= 2 || lines.length <= 3);
}
