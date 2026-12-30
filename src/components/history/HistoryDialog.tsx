import { useEffect, useState } from "react";
import { api } from "../../api";
import type { PageMeta, VersionMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { Icon } from "../common/Icon";
import { flush } from "../editor/autosave";
import { relativeTime } from "../home/format";
import { ContentPreview } from "./ContentPreview";
import { Changes } from "./Changes";
import { locale, plural, t } from "../../i18n";

const fmt = (ms: number) =>
  new Date(ms).toLocaleString(locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Historique des versions d'une page : liste, aperçu, restauration (réversible). */
export function HistoryDialog({ page, onClose, onRestored }: { page: PageMeta; onClose: () => void; onRestored: () => void }) {
  const { fail, toast } = useApp();
  const [list, setList] = useState<VersionMeta[] | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [preview, setPreview] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [compared, setCompared] = useState(false);

  useEffect(() => {
    flush(page.id)
      .then(() => api.versionsList(page.id))
      .then((l) => {
        setList(l);
        if (l[0]) setSel(l[0].id);
      })
      .catch(fail);
  }, [page.id, fail]);
  useEffect(() => {
    if (sel === null) return;
    let alive = true;
    api
      .versionGet(sel)
      .then((c) => alive && setPreview(c.data))
      .catch(fail);
    return () => {
      alive = false;
    };
  }, [sel, fail]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const restore = async () => {
    if (sel === null) return;
    setBusy(true);
    try {
      await flush(page.id);
      await api.versionRestore(sel);
      toast(t("Version restaurée. L'état précédent reste dans l'historique."));
      onRestored();
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal history" role="dialog" aria-label={t("Historique des versions")} onMouseDown={(e) => e.stopPropagation()}>
        <header className="history-head">
          <h2>
            <Icon name="clock" size={18} /> {t("Historique des versions")}
          </h2>
          <button className="icon-btn" title={t("Fermer")} onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="history-body">
          <nav className="history-list">
            {list && list.length === 0 && (
              <p className="muted small pad">
                {page.kind === "database"
                  ? t("Pas encore de version. Carnet garde l'état de la base au début de chaque séance de travail (au plus 20 versions).")
                  : t("Pas encore de version. Carnet garde l'état de la page au début de chaque séance d'écriture (au plus 50 versions).")}
              </p>
            )}
            {list?.map((v) => (
              <button key={v.id} className={`history-item${sel === v.id ? " active" : ""}`} onClick={() => setSel(v.id)}>
                <span className="history-date">{fmt(v.createdAt)}</span>
                <span className="muted small">
                  {relativeTime(v.createdAt)}
                  {v.words > 0 && ` · ${page.kind === "database" ? plural(v.words, "{0} fiche", "{0} fiches") : `${v.words} ${t(v.words > 1 ? "mots" : "mot")}`}`}
                  {v.title !== page.title && t(" · « {0} »", v.title || t("Sans titre"))}
                </span>
              </button>
            ))}
          </nav>
          <div className="history-preview">
            {preview === null ? (
              !!list?.length && <p className="muted">{t("Chargement…")}</p>
            ) : compared ? (
              <Changes page={page} data={preview} />
            ) : (
              <ContentPreview kind={page.kind} data={preview} />
            )}
          </div>
        </div>
        <footer className="row end">
          {page.kind !== "drawing" && !!list?.length && (
            <label className="switch-row history-compare">
              <input type="checkbox" role="switch" className="switch" checked={compared} onChange={(e) => setCompared(e.target.checked)} />
              {t("Voir ce qui a changé depuis")}
            </label>
          )}
          <button className="btn ghost" onClick={onClose}>
            {t("Fermer")}
          </button>
          <button className="btn primary" disabled={sel === null || busy} onClick={restore}>
            {t("Restaurer cette version")}
          </button>
        </footer>
      </div>
    </div>
  );
}
