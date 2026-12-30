import { PageIcon } from "../common/PageIcon";
import { useState } from "react";
import type { PageKind } from "../../api/types";
import { useApp } from "../../stores/app";
import { movePages } from "../../stores/movePages";
import { displayTitle } from "../../stores/tree";
import { ContextMenu } from "../common/ContextMenu";
import { Icon, kindIcon } from "../common/Icon";
import { newItems } from "../sidebar/newItems";
import { locale, t } from "../../i18n";

const KIND_LABELS: Record<PageKind, string> = {
  document: t("Page"),
  database: t("Base de données"),
  drawing: t("Dessin"),
  mindmap: t("Carte mentale"),
  code: t("Dossier de code"),
  folder: t("Dossier"),
};

const DRAG_TYPE = "application/x-carnet-page";

const fmt = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric" });

/** Contenu d'un dossier : ses pages et sous-dossiers, et de quoi en ajouter. */
export function FolderView({ folderId }: { folderId: string }) {
  const { pages, openPage } = useApp();
  const [over, setOver] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const all = newItems(folderId);
  const children = pages
    .filter((p) => p.parentId === folderId && p.trashedAt === null)
    .sort((a, b) => Number(b.kind === "folder") - Number(a.kind === "folder") || a.position - b.position);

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
        void movePages([id], folderId);
      }}
    >
      <div className="folder-actions">
        {all.slice(0, 6).map((it) => (
          <button key={it.label} className="btn small" onClick={it.onClick}>
            <Icon name={it.icon} size={14} /> {it.label}
          </button>
        ))}
        <button
          className="btn small"
          aria-haspopup="menu"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ x: r.left, y: r.bottom + 4 });
          }}
        >
          {t("Plus")} <Icon name="chevronDown" size={12} />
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
      {menu && <ContextMenu x={menu.x} y={menu.y} items={all.slice(6)} onClose={() => setMenu(null)} />}
    </div>
  );
}
