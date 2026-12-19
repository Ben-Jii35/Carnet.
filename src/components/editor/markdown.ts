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
