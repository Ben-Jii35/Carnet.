import { PageIcon } from "./PageIcon";
import { useMemo, useState } from "react";
import { create } from "zustand";
import { useApp } from "../../stores/app";
import { movePages } from "../../stores/movePages";
import { usePageSelection } from "../../stores/pageSelection";
import { ancestors, displayTitle, isSelfOrDescendant } from "../../stores/tree";
import { fold } from "../search/match";
import { Icon, kindIcon } from "./Icon";
import { Modal } from "./Modal";
import { t as tl } from "../../i18n";

const useMoveStore = create<{ ids: string[] }>(() => ({ ids: [] }));

/** Ouvre la boîte « Déplacer vers… » pour une ou plusieurs pages. */
export function askMove(...ids: string[]) {
  useMoveStore.setState({ ids });
}

export function MoveHost() {
  const ids = useMoveStore((s) => s.ids);
  if (!ids.length) return null;
  return <MoveDialog key={ids.join()} ids={ids} onClose={() => useMoveStore.setState({ ids: [] })} />;
}

function MoveDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const pages = useApp((s) => s.pages);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const page = pages.find((p) => p.id === ids[0]);
  // Dossier commun : y déplacer les pages ne changerait rien.
  const parents = new Set(pages.filter((p) => ids.includes(p.id)).map((p) => p.parentId));
  const shared = parents.size === 1 ? [...parents][0] : undefined;

  const targets = useMemo(() => {
    const f = fold(q.trim());
    const list = pages
      .filter((p) => p.trashedAt === null && !p.isTemplate && (p.kind === "folder" || p.kind === "document"))
      .filter((p) => !ids.some((id) => isSelfOrDescendant(pages, id, p.id)) && p.id !== shared)
      .map((p) => ({ p, path: ancestors(pages, p.id).map(displayTitle).join(" / ") }))
      .filter(({ p, path }) => !f || fold(`${displayTitle(p)} ${path}`).includes(f))
      // Dossiers d'abord, puis ordre alphabétique.
      .sort((a, b) => Number(b.p.kind === "folder") - Number(a.p.kind === "folder") || displayTitle(a.p).localeCompare(displayTitle(b.p), "fr"));
    return [...(shared !== null && (!f || fold("racine du coffre").includes(f)) ? [null] : []), ...list.slice(0, 50)];
  }, [pages, ids, shared, q]);

  const move = (target: string | null) => {
    onClose();
    usePageSelection.getState().clear();
    return movePages(ids, target);
  };

  if (!page) return null;
  return (
    <Modal title={ids.length > 1 ? tl("Déplacer {0} pages", ids.length) : tl("Déplacer « {0} »", displayTitle(page))} onClose={onClose}>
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
