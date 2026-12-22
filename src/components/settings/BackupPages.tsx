import { useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { BackupPage } from "../../api/types";
import { fold } from "../common/fold";
import { locale, t } from "../../i18n";
import { useApp } from "../../stores/app";
import { Icon } from "../common/Icon";
import { Modal } from "../common/Modal";
import { ContentPreview } from "../history/ContentPreview";

const MAX = 200;
const STATES: Record<BackupPage["state"], string> = { missing: t("absente du coffre"), changed: t("différente aujourd'hui"), same: t("identique") };

/** Choisir une page dans une sauvegarde déjà ouverte, la voir, et l'ajouter au coffre. */
export function BackupPagesDialog({ pages, onClose }: { pages: BackupPage[]; onClose: () => void }) {
  const { fail, toast, refreshPages, openPage } = useApp();
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState<BackupPage | null>(null);
  const [content, setContent] = useState<{ id: string; data: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  // Une archive protégée est ouverte en clair dans le coffre : on l'efface dès qu'elle ne sert plus.
  useEffect(() => () => void api.backupPagesClose().catch(() => {}), []);

  const found = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return pages.filter((p) => words.every((w) => fold([...p.parents, p.title].join(" ")).includes(w)));
  }, [pages, query]);

  useEffect(() => {
    if (!sel) return;
    let alive = true;
    api
      .backupPageContent(sel.id)
      .then((c) => alive && setContent({ id: sel.id, data: c.data }))
      .catch(fail);
    return () => {
      alive = false;
    };
  }, [sel, fail]);

  const restore = async () => {
    if (!sel) return;
    setBusy(true);
    try {
      const page = await api.backupPageRestore(sel.id);
      await refreshPages();
      onClose();
      openPage(page.id);
      toast(t("Page récupérée"));
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };

  return (
    <Modal title={t("Récupérer une page")} className="history" onClose={busy ? () => {} : onClose}>
      <div className="history-body">
        <div className="backup-pages">
          <input className="input" type="search" autoFocus placeholder={t("Chercher une page…")} aria-label={t("Chercher une page…")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <nav className="history-list">
            {found.length === 0 && <p className="muted small pad">{t("Aucune page trouvée.")}</p>}
            {found.slice(0, MAX).map((p) => (
              <button key={p.id} className={`history-item${sel?.id === p.id ? " active" : ""}`} onClick={() => setSel(p)}>
                <span className="backup-page-title">{p.title || t("Sans titre")}</span>
                <span className="muted small">
                  {new Date(p.updatedAt).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" })} · {STATES[p.state]}
                </span>
                {p.parents.length > 0 && <span className="muted small">{p.parents.join(" / ")}</span>}
              </button>
            ))}
            {found.length > MAX && <p className="muted small pad">{t("{0} autres pages : précise ta recherche.", found.length - MAX)}</p>}
          </nav>
        </div>
        <div className="history-preview">
          {!sel ? (
            <p className="muted">{t("Choisis une page pour la voir. Les pages verrouillées et les bases de données reviennent seulement avec tout le coffre.")}</p>
          ) : content?.id === sel.id ? (
            <ContentPreview kind={sel.kind} data={content.data} />
          ) : (
            <p className="muted">{t("Chargement…")}</p>
          )}
        </div>
      </div>
      <footer className="row end">
        <span className="muted small grow">{t("La page est ajoutée au coffre : rien n'est remplacé.")}</span>
        <button className="btn ghost" disabled={busy} onClick={onClose}>
          {t("Fermer")}
        </button>
        <button className="btn primary" disabled={!sel || busy} onClick={() => void restore()}>
          <Icon name="refresh" size={14} /> {t("Récupérer cette page")}
        </button>
      </footer>
    </Modal>
  );
}
