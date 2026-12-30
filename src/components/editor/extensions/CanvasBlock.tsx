import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { useEffect, useState } from "react";
import type { PageMeta } from "../../../api/types";
import { onScreen, useApp } from "../../../stores/app";
import { displayTitle } from "../../../stores/tree";
import { t } from "../../../i18n";
import { Icon, kindIcon } from "../../common/Icon";
import { InlinePageIcon } from "../../common/PageIcon";
import { onSavingChange } from "../autosave";
import { BlockPicker } from "../BlockPicker";
import { canvasImage, type CanvasKind } from "../canvasImage";

interface Options {
  parentId: string | null;
}

/** Image à jour du dessin : relue quand il change, y compris pendant qu'on le modifie à côté. */
function Preview({ page, kind }: { page: PageMeta; kind: CanvasKind }) {
  const theme = useApp((s) => s.config.theme);
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  const { id, updatedAt, isLocked, title } = page;
  useEffect(() => {
    if (isLocked) return;
    let alive = true;
    const read = () =>
      canvasImage(id, kind, title, document.documentElement.dataset.theme === "dark")
        .then((x) => alive && setSrc(x))
        .catch(() => alive && setSrc(null));
    void read();
    const off = onSavingChange((state) => state === "saved" && onScreen(id) && void read());
    return () => {
      alive = false;
      off();
    };
  }, [id, kind, title, updatedAt, isLocked, theme]);
  const open = () => (onScreen(id) ? useApp.getState().openPage(id) : useApp.getState().openSide(id));
  const hint = t("Modifier à côté");
  if (isLocked) return <p className="canvas-empty muted">{t("Cette page est verrouillée.")}</p>;
  return (
    <button className="canvas-image" title={hint} aria-label={`${displayTitle(page)}, ${hint}`} onClick={open}>
      {src ? <img src={src} alt="" /> : <span className="canvas-empty muted">{src === null ? t("Encore vide : clique pour commencer.") : ""}</span>}
    </button>
  );
}

function CanvasBlockView({ node, updateAttributes, deleteNode, editor, getPos, extension }: ReactNodeViewProps) {
  const { pageId, kind } = node.attrs as { pageId: string | null; kind: CanvasKind };
  const page = useApp((s) => s.pages.find((p) => p.id === pageId));
  const openPage = useApp((s) => s.openPage);
  const remove = () => {
    deleteNode();
    editor.commands.focus();
  };
  const pick = (p: PageMeta, created: boolean) => {
    updateAttributes({ pageId: p.id, label: p.title });
    const pos = getPos();
    if (typeof pos === "number") editor.commands.focus(pos + node.nodeSize + 1);
    // Tout juste créé : autant commencer à dessiner.
    if (created) useApp.getState().openSide(p.id);
  };
  const label = t("Retirer de la page (l'original est gardé)");
  const removeButton = editor.isEditable && (
    <button className="icon-btn small db-block-remove" title={label} aria-label={label} onClick={remove}>
      ×
    </button>
  );
  return (
    <NodeViewWrapper className="db-block canvas-block" contentEditable={false} tabIndex={-1}>
      {!pageId ? (
        editor.isEditable && <BlockPicker kind={kind} parentId={(extension.options as Options).parentId} onPick={pick} onCancel={remove} />
      ) : !page || page.trashedAt !== null ? (
        <div className="db-block-head">
          <span className="muted">{page ? t("« {0} » est dans la corbeille.", displayTitle(page)) : t("Cette page n'existe plus.")}</span>
          {removeButton}
        </div>
      ) : (
        <>
          <div className="db-block-head">
            <button className="db-block-title" title={t("Ouvrir la page")} onClick={() => openPage(page.id)}>
              {page.icon ? <InlinePageIcon icon={page.icon} /> : <Icon name={kindIcon(page.kind)} size={15} />}
              {displayTitle(page)}
            </button>
            {removeButton}
          </div>
          <Preview page={page} kind={kind} />
        </>
      )}
    </NodeViewWrapper>
  );
}

/**
 * Dessin ou carte mentale affiché dans une page. Le bloc ne garde que la page visée : `pageId` en fait
 * un lien (rétroliens, graphe), et l'image suit l'original.
 */
export const CanvasBlock = Node.create<Options>({
  name: "canvasBlock",
  group: "block",
  atom: true,
  addOptions: () => ({ parentId: null }),
  addAttributes() {
    return {
      pageId: { default: null, parseHTML: (el) => el.getAttribute("data-page-id"), renderHTML: (a) => (a.pageId ? { "data-page-id": a.pageId } : {}) },
      kind: { default: "drawing", parseHTML: (el) => (el.getAttribute("data-kind") === "mindmap" ? "mindmap" : "drawing"), renderHTML: (a) => ({ "data-kind": a.kind }) },
      label: { default: "", parseHTML: (el) => el.textContent ?? "", renderHTML: () => ({}) },
    };
  },
  parseHTML: () => [{ tag: 'div[data-type="canvas"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-type": "canvas" }), String(node.attrs.label ?? "")],
  renderMarkdown: (node) => (node.attrs?.pageId ? `[[${node.attrs.label ?? ""}]]` : ""),
  addNodeView() {
    return ReactNodeViewRenderer(CanvasBlockView, { stopEvent: () => true, ignoreMutation: () => true });
  },
});
