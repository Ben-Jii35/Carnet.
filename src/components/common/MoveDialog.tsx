import { PageIcon } from "./PageIcon";
import { useMemo, useState } from "react";
import { create } from "zustand";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { ancestors, displayTitle, isSelfOrDescendant } from "../../stores/tree";
import { fold } from "../search/match";
import { Icon, kindIcon } from "./Icon";
import { Modal } from "./Modal";
import { t as tl } from "../../i18n";

const useMoveStore = create<{ pageId: string | null }>(() => ({ pageId: null }));

/** Ouvre la boîte « Déplacer vers… » pour une page. */
export function askMove(pageId: string) {
  useMoveStore.setState({ pageId });
}

export function MoveHost() {
  const pageId = useMoveStore((s) => s.pageId);
  if (!pageId) return null;
  return <MoveDialog key={pageId} pageId={pageId} onClose={() => useMoveStore.setState({ pageId: null })} />;
}

function MoveDialog({ pageId, onClose }: { pageId: string; onClose: () => void }) {
  const pages = useApp((s) => s.pages);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const page = pages.find((p) => p.id === pageId);

  const targets = useMemo(() => {
    const f = fold(q.trim());
    const list = pages
      .filter((p) => p.trashedAt === null && !p.isTemplate && (p.kind === "folder" || p.kind === "document"))
      .filter((p) => !isSelfOrDescendant(pages, pageId, p.id) && p.id !== page?.parentId)
      .map((p) => ({ p, path: ancestors(pages, p.id).map(displayTitle).join(" / ") }))
      .filter(({ p, path }) => !f || fold(`${displayTitle(p)} ${path}`).includes(f))
      // Dossiers d'abord, puis ordre alphabétique.
      .sort((a, b) => Number(b.p.kind === "folder") - Number(a.p.kind === "folder") || displayTitle(a.p).localeCompare(displayTitle(b.p), "fr"));
    return [...(page?.parentId && (!f || fold("racine du coffre").includes(f)) ? [null] : []), ...list.slice(0, 50)];
  }, [pages, pageId, page?.parentId, q]);

  const move = async (target: string | null) => {
    const { fail, toast, refreshPages } = useApp.getState();
    onClose();
    try {
      const siblings = pages.filter((p) => p.parentId === target && p.trashedAt === null && p.id !== pageId).length;
      await api.pageMove(pageId, target, siblings);
      await refreshPages();
      const t = target ? pages.find((p) => p.id === target) : null;
      toast(tl("Déplacée vers {0}", t ? `« ${displayTitle(t)} »` : "la racine"));
    } catch (e) {
      fail(e);
    }
  };

  if (!page) return null;
  return (
    <Modal title={tl("Déplacer « {0} »", displayTitle(page))} onClose={onClose}>
      <input
        className="input"
        autoFocus
        placeholder={tl("Chercher un dossier ou une page…")}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setSel(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setSel((s) => Math.min(targets.length - 1, s + 1));
          else if (e.key === "ArrowUp") setSel((s) => Math.max(0, s - 1));
          else if (e.key === "Enter" && targets[sel] !== undefined) void move(targets[sel] ? targets[sel]!.p.id : null);
          else return;
          e.preventDefault();
        }}
      />
      <div className="move-list">
        {targets.length === 0 && <p className="muted small">{tl("Aucun emplacement trouvé.")}</p>}
        {targets.map((t, i) =>
          t === null ? (
            <button key="root" className={`move-item${i === sel ? " sel" : ""}`} onMouseEnter={() => setSel(i)} onClick={() => void move(null)}>
              <Icon name="home" size={15} />
              <span>{tl("Racine du coffre")}</span>
            </button>
          ) : (
            <button key={t.p.id} className={`move-item${i === sel ? " sel" : ""}`} onMouseEnter={() => setSel(i)} onClick={() => void move(t.p.id)}>
              {t.p.icon ? <span className="move-emoji"><PageIcon icon={t.p.icon} size={15} /></span> : <Icon name={kindIcon(t.p.kind)} size={15} />}
              <span className="move-title">{displayTitle(t.p)}</span>
              {t.path && <span className="move-path muted">{t.path}</span>}
            </button>
          ),
        )}
      </div>
    </Modal>
  );
}
