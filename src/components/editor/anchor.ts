import type { Editor } from "@tiptap/core";

/** Titre à atteindre à l'ouverture d'une page (lien `[[Page#Titre]]`). */
const pending = new Map<string, string>();

export function setPendingAnchor(pageId: string, heading: string) {
  pending.set(pageId, heading);
}

export function takePendingAnchor(pageId: string): string | undefined {
  const h = pending.get(pageId);
  pending.delete(pageId);
  return h;
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** Place le curseur sur le premier titre qui porte ce texte et le fait défiler à l'écran. */
export function scrollToHeading(editor: Editor, heading: string): boolean {
  const want = norm(heading);
  let at = -1;
  editor.state.doc.descendants((n, pos) => {
    if (at >= 0) return false;
    if (n.type.name === "heading" && norm(n.textContent) === want) at = pos;
    return true;
  });
  if (at < 0) return false;
  editor.chain().setTextSelection(at + 1).run();
  const dom = editor.view.nodeDOM(at) as HTMLElement | null;
  dom?.scrollIntoView({ block: "start", behavior: "smooth" });
  return true;
}
