import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import type { PageMeta } from "../../../api/types";
import { useApp } from "../../../stores/app";
import { displayTitle } from "../../../stores/tree";
import { Icon } from "../../common/Icon";
import { InlinePageIcon } from "../../common/PageIcon";
import { DatabaseView } from "../../database/DatabaseView";
import { t } from "../../../i18n";
import { BlockPicker } from "../BlockPicker";

interface Options {
  /** Page qui contient le bloc : une base créée ici est rangée dedans. */
  parentId: string | null;
}

function DatabaseBlockView({ node, updateAttributes, deleteNode, editor, getPos, extension }: ReactNodeViewProps) {
  const { pageId, viewId } = node.attrs as { pageId: string | null; viewId: string | null };
  const page = useApp((s) => s.pages.find((p) => p.id === pageId));
  const openPage = useApp((s) => s.openPage);
  const pick = (p: PageMeta) => {
    updateAttributes({ pageId: p.id, viewId: null, label: p.title });
    // On continue d'écrire sous la base.
    const pos = getPos();
    if (typeof pos === "number") editor.commands.focus(pos + node.nodeSize + 1);
  };
  const remove = () => {
    deleteNode();
    editor.commands.focus();
  };
  return (
    // tabIndex : un clic dans le bloc y amène le clavier, sinon Ctrl Z annulerait dans le texte de la page.
    <NodeViewWrapper className="db-block" contentEditable={false} tabIndex={-1}>
      {!pageId ? (
        editor.isEditable && (
          <BlockPicker kind="database" parentId={(extension.options as Options).parentId} onPick={pick} onCancel={remove} />
        )
      ) : !page || page.trashedAt !== null ? (
        <div className="db-block-head">
          <span className="muted">{page ? t("La base « {0} » est dans la corbeille.", displayTitle(page)) : t("Cette base n'existe plus.")}</span>
          {editor.isEditable && <RemoveButton onClick={remove} />}
        </div>
      ) : (
        <>
          <div className="db-block-head">
            <button className="db-block-title" title={t("Ouvrir la base")} onClick={() => openPage(page.id)}>
              {page.icon ? <InlinePageIcon icon={page.icon} /> : <Icon name="table" size={15} />}
              {displayTitle(page)}
            </button>
            {editor.isEditable && <RemoveButton onClick={remove} />}
          </div>
          <DatabaseView key={page.id} pageId={page.id} embedded={{ viewId, onView: (id) => editor.isEditable && updateAttributes({ viewId: id }) }} />
        </>
      )}
    </NodeViewWrapper>
  );
}

const RemoveButton = ({ onClick }: { onClick: () => void }) => (
  <button className="icon-btn small db-block-remove" title={t("Retirer de la page (la base est gardée)")} aria-label={t("Retirer de la page (la base est gardée)")} onClick={onClick}>
    ×
  </button>
);

/**
 * Base de données affichée dans une page. Le bloc ne garde que la base et la vue choisie :
 * les données restent dans la base, et `pageId` en fait un lien (rétroliens, graphe).
 */
export const DatabaseBlock = Node.create<Options>({
  name: "databaseBlock",
  group: "block",
  atom: true,
  // Pas `draggable` : le navigateur déplacerait le bloc à la place d'une carte. La poignée suffit.
  addOptions: () => ({ parentId: null }),
  addAttributes() {
    return {
      pageId: { default: null, parseHTML: (el) => el.getAttribute("data-page-id"), renderHTML: (a) => (a.pageId ? { "data-page-id": a.pageId } : {}) },
      viewId: { default: null, parseHTML: (el) => el.getAttribute("data-view-id"), renderHTML: (a) => (a.viewId ? { "data-view-id": a.viewId } : {}) },
      label: { default: "", parseHTML: (el) => el.textContent ?? "", renderHTML: () => ({}) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-type="database"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-type": "database" }), String(node.attrs.label ?? "")],
  renderMarkdown: (node) => (node.attrs?.pageId ? `[[${node.attrs.label ?? ""}]]` : ""),
  // Une carte de Kanban déplacée dans le bloc ne vise pas le texte de la page.
  extendNodeSchema(extension) {
    return extension.name === this.name ? { disableDropCursor: true } : {};
  },
  addNodeView() {
    return ReactNodeViewRenderer(DatabaseBlockView, { stopEvent: () => true, ignoreMutation: () => true });
  },
});
