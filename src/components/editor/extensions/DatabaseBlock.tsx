import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../../api";
import type { PageMeta } from "../../../api/types";
import { useApp } from "../../../stores/app";
import { displayTitle } from "../../../stores/tree";
import { Icon } from "../../common/Icon";
import { InlinePageIcon } from "../../common/PageIcon";
import { fold } from "../../common/fold";
import { askText } from "../../common/prompt";
import { DatabaseView } from "../../database/DatabaseView";
import { t } from "../../../i18n";

interface Options {
  /** Page qui contient le bloc : une base créée ici est rangée dedans. */
  parentId: string | null;
}

/** Bloc encore vide : choisir une base du coffre ou en créer une. */
function Picker({ onPick, onCancel, parentId }: { onPick: (page: PageMeta) => void; onCancel: () => void; parentId: string | null }) {
  const pages = useApp((s) => s.pages);
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // Après l'éditeur, qui reprend le curseur en insérant le bloc.
  useEffect(() => {
    const timer = setTimeout(() => input.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);
  const found = useMemo(() => {
    const q = fold(query.trim());
    return pages
      .filter((p) => p.kind === "database" && p.trashedAt === null && !p.isTemplate && fold(displayTitle(p)).includes(q))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [pages, query]);
  const create = async () => {
    const title = await askText({ title: t("Nouvelle base de données"), label: t("Nom"), initial: query.trim(), confirmLabel: t("Créer") });
    if (title === null) return;
    const { upsertPage, fail } = useApp.getState();
    try {
      const { page } = await api.dbCreate(parentId, title.trim());
      upsertPage(page);
      onPick(page);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <div className="db-picker">
      <input
        ref={input}
        className="input"
        placeholder={t("Quelle base afficher ?")}
        aria-label={t("Quelle base afficher ?")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          else if (e.key === "Enter") {
            e.preventDefault();
            if (found.length) onPick(found[0]);
            else void create();
          }
        }}
      />
      <div className="db-picker-list">
        {found.map((p) => (
          <button key={p.id} className="picker-row" onClick={() => onPick(p)}>
            <span>
              {p.icon ? <InlinePageIcon icon={p.icon} /> : <Icon name="table" size={14} />} {displayTitle(p)}
            </span>
          </button>
        ))}
        <button className="picker-row" onClick={() => void create()}>
          <span>
            <Icon name="plus" size={14} /> {t("Nouvelle base de données")}
          </span>
        </button>
      </div>
    </div>
  );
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
          <Picker parentId={(extension.options as Options).parentId} onPick={pick} onCancel={remove} />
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
