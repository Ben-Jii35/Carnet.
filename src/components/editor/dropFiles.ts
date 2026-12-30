// Fichiers déposés ou collés dans une page : images, PDF, et tout le reste en pièce jointe.
import type { EditorView } from "@tiptap/pm/view";
import { importFile } from "../../api/importer";
import { isPdf } from "./extensions/PdfBlock";
import { isImageFile } from "./extensions/VaultImage";

/** Importe les fichiers et les insère dans l'ordre à `pos`, ou à la sélection. */
export async function insertFiles(pageId: string, view: EditorView, files: File[], pos: number | undefined, onError: (e: unknown) => void) {
  let at = pos;
  for (const f of files) {
    try {
      const info = await importFile(pageId, f);
      if (view.isDestroyed) return;
      const { image, pdfBlock, fileBlock } = view.state.schema.nodes;
      const attrs = { fileId: info.id, name: f.name, size: info.size };
      const node = isImageFile(f) ? image.create({ fileId: info.id, alt: f.name }) : (isPdf(f.name, f.type) ? pdfBlock : fileBlock).create(attrs);
      const { tr, doc } = view.state;
      if (at === undefined) tr.replaceSelectionWith(node);
      else {
        const p = Math.min(at, doc.content.size);
        tr.insert(p, node);
        at = p + (tr.doc.content.size - doc.content.size);
      }
      view.dispatch(tr.scrollIntoView());
    } catch (e) {
      onError(e);
    }
  }
}

/**
 * Sans ce garde-fou, la fenêtre ouvre elle-même un fichier lâché hors d'une page, à la place de Carnet.
 * Les zones qui acceptent les fichiers (page, dessin) ont déjà répondu quand l'événement arrive ici.
 */
export function refuseStrayFiles() {
  const refuse = (e: DragEvent) => {
    if (e.defaultPrevented || !e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "none";
  };
  window.addEventListener("dragover", refuse);
  window.addEventListener("drop", refuse);
}
