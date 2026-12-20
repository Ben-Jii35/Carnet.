import Image from "@tiptap/extension-image";
import type { EditorView } from "@tiptap/pm/view";
import { fileUrl } from "../../../api";
import { importFile } from "../../../api/importer";

/**
 * Image stockée dans le coffre. Le document ne garde que `fileId` (hash du fichier) ;
 * l'URL `carnet://` est calculée à l'affichage. C'est `fileId` que Rust utilise
 * pour le comptage de références.
 */
export const VaultImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      fileId: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-file-id"),
        renderHTML: (attrs) => (attrs.fileId ? { "data-file-id": attrs.fileId, src: fileUrl(attrs.fileId) } : {}),
      },
    };
  },
  renderMarkdown: (node) => {
    const alt = String(node.attrs?.alt ?? "").replace(/[\[\]]/g, "");
    const src = node.attrs?.fileId ? `carnet-file:${node.attrs.fileId}` : (node.attrs?.src ?? "");
    return `![${alt}](${src})`;
  },
  parseMarkdown: (token, helpers) => {
    const href = String(token.href ?? "");
    const fileId = href.startsWith("carnet-file:") ? href.slice("carnet-file:".length) : null;
    return helpers.createNode("image", { src: fileId ? null : href, fileId, alt: token.text ?? null });
  },
}).configure({
  inline: false,
  allowBase64: false,
  resize: { enabled: true, directions: ["bottom-left", "bottom-right", "left", "right"], minWidth: 80, minHeight: 40, alwaysPreserveAspectRatio: true },
});

export function isImageFile(f: File) {
  return f.type.startsWith("image/");
}

/** Importe des fichiers image et les insère à `pos` (ou à la sélection). */
export async function insertImageFiles(view: EditorView, files: File[], pos?: number, onError?: (e: unknown) => void) {
  for (const file of files) {
    try {
      const info = await importFile(file);
      insertImageNode(view, info.id, file.name, pos);
    } catch (e) {
      onError?.(e);
    }
  }
}

export function insertImageNode(view: EditorView, fileId: string, alt: string | null, pos?: number) {
  const type = view.state.schema.nodes.image;
  if (!type) return;
  const node = type.create({ fileId, alt });
  const tr = pos === undefined ? view.state.tr.replaceSelectionWith(node) : view.state.tr.insert(pos, node);
  view.dispatch(tr.scrollIntoView());
}
