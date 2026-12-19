import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import type { TrashContent } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Confirm } from "../common/Modal";

const fmtDate = (ms: number | null) => (ms ? new Date(ms).toLocaleString("fr-FR") : "");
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
      toast("Page restaurée");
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
        toast(`${r.pagesDeleted} page(s) et ${r.filesDeleted} fichier(s) supprimés définitivement`);
      } else if (c?.kind === "purge") {
        await api.pagePurge(c.id);
        toast("Page supprimée définitivement");
      }
      await refreshPages();
      await load();
    } catch (e) {
      fail(e);
    }
  };

  const empty = trash && trash.pages.length === 0 && trash.files.length === 0;

  return (
    <div className="panel">
      <header className="panel-head">
        <h1>Corbeille</h1>
        <button className="btn danger" disabled={!trash || !!empty} onClick={() => setConfirm({ kind: "empty" })}>
          Vider la corbeille
        </button>
      </header>
      {empty && <p className="muted">La corbeille est vide.</p>}
      {trash && trash.pages.length > 0 && (
        <section>
          <h3>Pages</h3>
          <ul className="list">
            {trash.pages.map((p) => (
              <li key={p.id} className="list-row">
                <span>
                  {p.icon ? `${p.icon} ` : ""}{displayTitle(p)}
                  <span className="muted small"> · supprimée le {fmtDate(p.trashedAt)}</span>
                </span>
                <span className="row">
                  <button className="btn small" onClick={() => restore(p.id).then(() => openPage(p.id))}>
                    Restaurer
                  </button>
                  <button
                    className="btn small ghost danger-text"
                    onClick={() => setConfirm({ kind: "purge", id: p.id, title: displayTitle(p) })}
                  >
                    Supprimer
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {trash && trash.files.length > 0 && (
        <section>
          <h3>Fichiers inutilisés</h3>
          <p className="muted small">
            Ces fichiers ne sont plus utilisés par aucune page. Ils seront effacés du dossier du coffre quand tu
            videras la corbeille. Annuler leur suppression dans une page (Ctrl+Z) les garde.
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
      {confirm && (
        <Confirm
          title={confirm.kind === "empty" ? "Vider la corbeille ?" : `Supprimer « ${confirm.title} » ?`}
          message="Cette action est définitive : les pages et les fichiers inutilisés seront effacés du disque."
          confirmLabel="Supprimer définitivement"
          danger
          onConfirm={doConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
