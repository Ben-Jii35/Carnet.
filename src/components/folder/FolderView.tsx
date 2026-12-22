import { PageIcon } from "../common/PageIcon";
import { useState } from "react";
import { api } from "../../api";
import type { PageKind } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Icon, kindIcon } from "../common/Icon";
import { locale, t } from "../../i18n";

const KIND_LABELS: Record<PageKind, string> = {
  document: t("Page"),
  database: t("Base de données"),
  drawing: t("Dessin"),
  mindmap: t("Carte mentale"),
  folder: t("Dossier"),
};

const DRAG_TYPE = "application/x-carnet-page";

const fmt = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric" });

/** Contenu d'un dossier : ses pages et sous-dossiers, et de quoi en ajouter. */
export function FolderView({ folderId }: { folderId: string }) {
  const { pages, openPage, createPage, upsertPage, refreshPages, fail } = useApp();
  const [over, setOver] = useState(false);
  const children = pages
    .filter((p) => p.parentId === folderId && p.trashedAt === null)
    .sort((a, b) => Number(b.kind === "folder") - Number(a.kind === "folder") || a.position - b.position);

  const newDatabase = async () => {
    try {
      const db = await api.dbCreate(folderId, "");
      upsertPage(db.page);
      openPage(db.page.id);
    } catch (e) {
      fail(e);
    }
  };

  return (
    <div
      className={`folder-view${over ? " drop" : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (!id || id === folderId) return;
        api.pageMove(id, folderId, children.length).then(refreshPages).catch(fail);
      }}
    >
      <div className="folder-actions">
        <button className="btn small" onClick={() => createPage(folderId)}>
          <Icon name="page" size={14} /> {t("Page")}
        </button>
        <button className="btn small" onClick={() => createPage(folderId, "folder")}>
          <Icon name="folder" size={14} /> {t("Dossier")}
        </button>
        <button className="btn small" onClick={newDatabase}>
          <Icon name="table" size={14} /> {t("Base de données")}
        </button>
        <button className="btn small" onClick={() => createPage(folderId, "drawing")}>
          <Icon name="pen" size={14} /> {t("Dessin")}
        </button>
        <button className="btn small" onClick={() => createPage(folderId, "mindmap")}>
          <Icon name="mindmap" size={14} /> {t("Carte mentale")}
        </button>
      </div>
      {children.length === 0 ? (
        <p className="muted folder-empty">{t("Ce dossier est vide. Ajoute une page ou glisse-en une depuis la barre latérale.")}</p>
      ) : (
        <div className="folder-list" role="list">
          {children.map((p) => {
            const count = pages.filter((x) => x.parentId === p.id && x.trashedAt === null).length;
            return (
              <button
                key={p.id}
                role="listitem"
                className="folder-item"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_TYPE, p.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onClick={() => openPage(p.id)}
              >
                <span className="tree-icon"><PageIcon icon={p.icon} fallback={kindIcon(p.kind)} size={16} /></span>
                <span className="folder-title">{displayTitle(p)}</span>
                <span className="muted">{p.isLocked && <Icon name="lock" size={12} />}</span>
                <span className="folder-meta">
                  {p.kind === "folder" ? t("{0} élément{1}", count, count > 1 ? "s" : "") : KIND_LABELS[p.kind]}
                </span>
                <span className="folder-meta">{fmt.format(new Date(p.updatedAt))}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
