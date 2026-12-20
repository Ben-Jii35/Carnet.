import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { api } from "../../../api";
import { useApp } from "../../../stores/app";
import { Icon } from "../../common/Icon";
import { t } from "../../../i18n";

export const fmtSize = (n: number) =>
  n < 1024 ? `${n} o` : n < 1024 * 1024 ? `${Math.ceil(n / 1024)} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`;

function FileView({ node, selected, editor, getPos }: ReactNodeViewProps) {
  const { fileId, name, size } = node.attrs as { fileId: string; name: string; size: number };
  return (
    <NodeViewWrapper className={`file-block${selected ? " selected" : ""}`} contentEditable={false} data-drag-handle>
      <Icon name="file" size={18} />
      <span className="file-name">{name || t("Fichier")}</span>
      <span className="muted small">{size ? fmtSize(size) : ""}</span>
      {/\.pdf$/i.test(name) && editor.isEditable && (
        <button
          type="button"
          className="btn small ghost"
          title={t("Lire et annoter le PDF dans la page")}
          onClick={() => {
            const pos = getPos();
            if (typeof pos === "number") editor.chain().setNodeSelection(pos).insertContent({ type: "pdfBlock", attrs: { fileId, name, size } }).run();
          }}
        >
          {t("Afficher")}
        </button>
      )}
      <button type="button" className="btn small" onClick={() => api.fileOpen(fileId).catch(useApp.getState().fail)}>
        {t("Ouvrir")}
      </button>
    </NodeViewWrapper>
  );
}

/** Pièce jointe : fichier copié dans `files/documents/`, ouvert avec l'application du système. */
export const FileBlock = Node.create({
  name: "fileBlock",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { fileId: { default: null }, name: { default: "" }, size: { default: 0 } };
  },
  parseHTML: () => [{ tag: 'div[data-type="file"]' }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-type": "file" })],
  renderMarkdown: (node) => `[📎 ${node.attrs?.name ?? "fichier"}](carnet-file:${node.attrs?.fileId ?? ""})`,
  addNodeView() {
    return ReactNodeViewRenderer(FileView);
  },
});
