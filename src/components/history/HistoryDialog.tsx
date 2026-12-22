import { generateHTML, type JSONContent } from "@tiptap/core";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { PageMeta, VersionMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { Icon } from "../common/Icon";
import { buildExtensions } from "../editor/extensions";
import { flush } from "../editor/autosave";
import { relativeTime } from "../home/format";
import type { DrawingScene } from "../drawing/DrawingView";
import { locale, t } from "../../i18n";

const DrawingPreview = lazy(() => import("../drawing/DrawingPreview"));

const fmt = (ms: number) =>
  new Date(ms).toLocaleString(locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Historique des versions d'une page : liste, aperçu, restauration (réversible). */
export function HistoryDialog({ page, onClose, onRestored }: { page: PageMeta; onClose: () => void; onRestored: () => void }) {
  const { fail, toast } = useApp();
  const [list, setList] = useState<VersionMeta[] | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [preview, setPreview] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const extensions = useMemo(() => buildExtensions(), []);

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

  const html = useMemo(() => {
    if (page.kind !== "document" || !preview) return null;
    try {
      return generateHTML(preview as JSONContent, extensions);
    } catch {
      return null;
    }
  }, [preview, page.kind, extensions]);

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
                {t("Pas encore de version. Carnet garde l'état de la page au début de chaque séance d'écriture (au plus 50 versions).")}
              </p>
            )}
            {list?.map((v) => (
              <button key={v.id} className={`history-item${sel === v.id ? " active" : ""}`} onClick={() => setSel(v.id)}>
                <span className="history-date">{fmt(v.createdAt)}</span>
                <span className="muted small">
                  {relativeTime(v.createdAt)}
                  {v.words > 0 && ` · ${v.words} ${t(v.words > 1 ? "mots" : "mot")}`}
                  {v.title !== page.title && t(" · « {0} »", v.title || t("Sans titre"))}
                </span>
              </button>
            ))}
          </nav>
          <div className="history-preview">
            {html ? (
              <div className="editor readonly" dangerouslySetInnerHTML={{ __html: html }} />
            ) : page.kind === "drawing" && preview ? (
              <Suspense fallback={<p className="muted">{t("Chargement…")}</p>}>
                <DrawingPreview scene={preview as Partial<DrawingScene>} />
              </Suspense>
            ) : (
              list &&
              list.length > 0 && <p className="muted">{page.kind === "document" ? t("Chargement…") : t("Aperçu indisponible pour ce type de page : restaure la version pour la voir.")}</p>
            )}
          </div>
        </div>
        <footer className="row end">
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
