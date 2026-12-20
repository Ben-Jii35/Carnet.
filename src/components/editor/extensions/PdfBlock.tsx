import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { api } from "../../../api";
import { useApp } from "../../../stores/app";
import { annotationsMarkdown, parseAnnotations } from "../../pdf/annotations";
import { PdfViewer } from "../../pdf/PdfViewer";
import { markdownToDoc } from "../markdown";
import { t } from "../../../i18n";

function PdfView({ node, updateAttributes, editor, getPos, selected }: ReactNodeViewProps) {
  const { fileId, name } = node.attrs as { fileId: string; name: string };
  const annotations = parseAnnotations(node.attrs.annotations);
  return (
    <NodeViewWrapper className={`pdf-block${selected ? " selected" : ""}`} contentEditable={false}>
      {fileId ? (
        <PdfViewer
          fileId={fileId}
          name={name}
          annotations={annotations}
          text={String(node.attrs.text ?? "")}
          readOnly={!editor.isEditable}
          onAnnotations={(list) => updateAttributes({ annotations: list })}
          onText={(text, ocr) => updateAttributes({ text, ocr })}
          onOpenExternal={() => api.fileOpen(fileId).catch(useApp.getState().fail)}
          onCopyAnnotations={() => {
            const pos = getPos();
            if (typeof pos !== "number") return;
            const blocks = markdownToDoc(annotationsMarkdown(name, annotations)).content ?? [];
            editor.chain().focus().insertContentAt(pos + node.nodeSize, blocks).run();
          }}
        />
      ) : (
        <p className="muted">{t("PDF manquant")}</p>
      )}
    </NodeViewWrapper>
  );
}

/**
 * PDF affiché dans la page : lecture, surlignages et notes. Le fichier reste dans
 * `files/documents/` ; le bloc garde ses annotations et son texte (pour la recherche).
 */
export const PdfBlock = Node.create({
  name: "pdfBlock",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      fileId: { default: null },
      name: { default: "" },
      size: { default: 0 },
      annotations: { default: [] },
      text: { default: "" },
      ocr: { default: false },
    };
  },
  parseHTML: () => [{ tag: 'div[data-type="pdf"]' }],
  renderHTML: ({ node, HTMLAttributes }) => {
    const { annotations: _a, text: _t, ...rest } = HTMLAttributes;
    return ["div", mergeAttributes(rest, { "data-type": "pdf" }), `📄 ${node.attrs.name || "document.pdf"}`];
  },
  renderMarkdown: (node) => {
    const link = `[📄 ${node.attrs?.name ?? "document.pdf"}](carnet-file:${node.attrs?.fileId ?? ""})`;
    const list = parseAnnotations(node.attrs?.annotations);
    return list.length ? `${link}\n\n${annotationsMarkdown(String(node.attrs?.name ?? ""), list)}` : link;
  },
  addNodeView() {
    // Les clics et la sélection de texte dans le PDF ne concernent pas l'éditeur.
    return ReactNodeViewRenderer(PdfView, { stopEvent: () => true, ignoreMutation: () => true });
  },
});

export const isPdf = (name: string, mime?: string) => mime === "application/pdf" || /\.pdf$/i.test(name);
