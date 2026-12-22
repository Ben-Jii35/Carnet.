import { PageIcon } from "../common/PageIcon";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import type { TrashContent } from "../../api/types";
import { useApp } from "../../stores/app";
import { getTrashAuto } from "../../stores/trashAuto";
import { displayTitle } from "../../stores/tree";
import { Confirm } from "../common/Modal";
import { Icon, kindIcon } from "../common/Icon";
import { relativeTime } from "../home/format";
import { locale, t } from "../../i18n";

const fmtDate = (ms: number | null) => (ms ? new Date(ms).toLocaleString(locale()) : "");
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.ceil(n / 1024)} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`);

export function TrashView() {
  const { refreshPages, openPage, fail, toast } = useApp();
  const [trash, setTrash] = useState<TrashContent | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: "empty" } | { kind: "purge"; id: string; title: string }>(null);

  const load = useCallback(() => api.trashList().then(setTrash).catch(fail), [fail]);
  useEffect(() => void load(), [load]);

  const restore = async (id: string) => {
    try {
      await api.pageRestore(id);
      await refreshPages();
      await load();
      toast(t("Page restaurée"));
    } catch (e) {
      fail(e);
    }
  };

  const doConfirm = async () => {
    const c = confirm;
    setConfirm(null);
    try {
      if (c?.kind === "empty") {
        const r = await api.trashEmpty();
        toast(t("{0} page(s) et {1} fichier(s) supprimés définitivement", r.pagesDeleted, r.filesDeleted));
      } else if (c?.kind === "purge") {
        await api.pagePurge(c.id);
        toast(t("Page supprimée définitivement"));
      }
      await refreshPages();
      await load();
    } catch (e) {
      fail(e);
    }
  };

  const empty = trash && trash.pages.length === 0 && trash.files.length === 0;
  const vaultId = useApp((s) => s.vault?.id);
  const autoDays = vaultId ? getTrashAuto(vaultId) : 0;

  return (
    <div className="agenda-page">
      <header className="page-topbar">
        <nav className="crumbs">
          <span className="crumb current">{t("Corbeille")}</span>
        </nav>
      </header>
      <div className="agenda-body">
      <div className="agenda-head">
        <h1>{t("Corbeille")}</h1>
        {!empty && trash && (
          <button className="btn danger" onClick={() => setConfirm({ kind: "empty" })}>
            {t("Vider la corbeille")}
          </button>
        )}
      </div>
      <p className="muted small trash-auto">
        {autoDays ? t("Les pages sont effacées définitivement après {0} jours dans la corbeille. ", autoDays) : ""}
        <button className="link-btn" onClick={() => useApp.getState().setView({ kind: "settings", tab: "vault" })}>
          {autoDays ? t("Modifier") : t("Vider automatiquement…")}
        </button>
      </p>
      {empty && (
        <div className="empty-state">
          <Icon name="trash" size={28} />
          <p>{t("La corbeille est vide.")}</p>
          <p className="muted small">{t("Les pages supprimées arrivent ici et peuvent être restaurées.")}</p>
        </div>
      )}
      {trash && trash.pages.length > 0 && (
        <section>
          <h3>{t("Pages")}</h3>
          <ul className="list">
            {trash.pages.map((p) => (
              <li key={p.id} className="list-row">
                <span className="trash-title">
                  {p.icon ? <span className="trash-icon"><PageIcon icon={p.icon} size={15} /></span> : <Icon name={kindIcon(p.kind)} size={15} className="trash-icon" />}
                  {displayTitle(p)}
                  <span className="muted small" title={fmtDate(p.trashedAt)}> {t("· supprimée")} {p.trashedAt ? relativeTime(p.trashedAt) : ""}</span>
                </span>
                <span className="row">
                  <button className="btn small" onClick={() => restore(p.id).then(() => openPage(p.id))}>
                    {t("Restaurer")}
                  </button>
                  <button
                    className="btn small ghost danger-text"
                    onClick={() => setConfirm({ kind: "purge", id: p.id, title: displayTitle(p) })}
                  >
                    {t("Supprimer")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {trash && trash.files.length > 0 && (
        <section>
          <h3>{t("Fichiers inutilisés")}</h3>
          <p className="muted small">
            {t("Ces fichiers ne sont plus utilisés par aucune page. Ils seront effacés du dossier du coffre quand tu videras la corbeille. Annuler leur suppression dans une page (Ctrl+Z) les garde.")}
          </p>
          <ul className="list">
            {trash.files.map((f) => (
              <li key={f.id} className="list-row">
                <span>
                  {f.originalName ?? `${f.id.slice(0, 12)}….${f.ext}`}
                  <span className="muted small"> · {fmtSize(f.size)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      </div>
      {confirm && (
        <Confirm
          title={confirm.kind === "empty" ? t("Vider la corbeille ?") : t("Supprimer « {0} » ?", confirm.title)}
          message={t("Cette action est définitive : les pages et les fichiers inutilisés seront effacés du disque.")}
          confirmLabel={t("Supprimer définitivement")}
          danger
          onConfirm={doConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
