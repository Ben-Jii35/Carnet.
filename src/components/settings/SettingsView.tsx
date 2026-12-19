import { open } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import type { BackupEntry, BackupSettings, CleanupReport, Theme } from "../../api/types";
import { useApp } from "../../stores/app";
import { AiSettings } from "./AiSettings";
import { CategoriesSettings } from "../categories/CategoriesSettings";
import { flushAll } from "../editor/autosave";
import { Confirm } from "../common/Modal";

type Unit = "minutes" | "heures" | "jours";
const UNIT_MIN: Record<Unit, number> = { minutes: 1, heures: 60, jours: 1440 };

function splitInterval(min: number): { n: number; unit: Unit } {
  if (min > 0 && min % 1440 === 0) return { n: min / 1440, unit: "jours" };
  if (min > 0 && min % 60 === 0) return { n: min / 60, unit: "heures" };
  return { n: min, unit: "minutes" };
}

const fmtDate = (ms: number) => new Date(ms).toLocaleString("fr-FR");
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.ceil(n / 1024)} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`);

export function SettingsView() {
  return (
    <div className="panel">
      <header className="panel-head">
        <h1>Réglages</h1>
      </header>
      <Appearance />
      <VaultSection />
      <BackupSection />
      <CategoriesSettings />
      <SecuritySection />
      <AiSettings />
      <Maintenance />
    </div>
  );
}

function Appearance() {
  const { config, setTheme } = useApp();
  const theme = config.theme ?? "system";
  const opts: [Theme, string][] = [
    ["system", "Système"],
    ["light", "Clair"],
    ["dark", "Sombre"],
  ];
  return (
    <section className="card">
      <h3>Apparence</h3>
      <div className="segmented">
        {opts.map(([v, l]) => (
          <button key={v} className={theme === v ? "on" : ""} onClick={() => setTheme(v)}>
            {l}
          </button>
        ))}
      </div>
    </section>
  );
}

function VaultSection() {
  const { vault, setVault, fail, toast } = useApp();
  const [name, setName] = useState(vault?.name ?? "");
  if (!vault) return null;
  return (
    <section className="card">
      <h3>Coffre</h3>
      <label className="field">
        <span>Nom</span>
        <div className="row">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <button
            className="btn"
            disabled={!name.trim() || name === vault.name}
            onClick={() =>
              api
                .vaultRename(name)
                .then((v) => {
                  useApp.setState({ vault: v });
                  toast("Coffre renommé");
                })
                .catch(fail)
            }
          >
            Renommer
          </button>
        </div>
      </label>
      <p className="muted small">
        Emplacement : <code>{vault.path}</code>
      </p>
      <div className="row">
        <button className="btn" onClick={() => revealItemInDir(`${vault.path}`).catch(fail)}>
          Ouvrir le dossier
        </button>
        <button className="btn ghost" onClick={() => api.vaultClose().then(() => setVault(null)).catch(fail)}>
          Fermer le coffre
        </button>
      </div>
    </section>
  );
}

function BackupSection() {
  const { vault, setVault, fail, toast } = useApp();
  const [s, setS] = useState<BackupSettings | null>(vault?.settings.backup ?? null);
  const [list, setList] = useState<BackupEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);

  const load = useCallback(() => api.backupList().then(setList).catch(fail), [fail]);
  useEffect(() => void load(), [load]);

  if (!vault || !s) return null;
  const iv = splitInterval(s.intervalMinutes);

  const save = (next: BackupSettings) => {
    setS(next);
    api
      .backupSettingsSet(next)
      .then((v) => {
        useApp.setState({ vault: v });
        load();
      })
      .catch(fail);
  };

  const now = async () => {
    setBusy(true);
    try {
      await flushAll();
      const b = await api.backupNow();
      toast(`Sauvegarde créée : ${b.fileName}`);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    const path = restoreTarget;
    setRestoreTarget(null);
    if (!path) return;
    setBusy(true);
    try {
      await flushAll();
      const v = await api.backupRestore(path);
      await setVault(v);
      toast("Sauvegarde restaurée. L'état précédent a été sauvegardé juste avant.");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const pickArchive = async () => {
    const f = await open({ title: "Restaurer une sauvegarde", filters: [{ name: "Sauvegarde Carnet", extensions: ["zip"] }] });
    if (typeof f === "string") setRestoreTarget(f);
  };

  const pickDir = async () => {
    const d = await open({ directory: true, title: "Dossier des sauvegardes" });
    if (typeof d === "string") save({ ...s, directory: d });
  };

  return (
    <section className="card">
      <h3>Sauvegardes</h3>
      <label className="check">
        <input type="checkbox" checked={s.enabled} onChange={(e) => save({ ...s, enabled: e.target.checked })} />
        Sauvegarde automatique
      </label>
      <fieldset disabled={!s.enabled} className="stack">
        <div className="row wrap">
          <span>Toutes les</span>
          <input
            type="number"
            min={0}
            className="narrow"
            value={iv.n}
            onChange={(e) => save({ ...s, intervalMinutes: Math.max(0, Number(e.target.value) || 0) * UNIT_MIN[iv.unit] })}
          />
          <select
            value={iv.unit}
            onChange={(e) => save({ ...s, intervalMinutes: iv.n * UNIT_MIN[e.target.value as Unit] })}
          >
            <option value="minutes">minutes</option>
            <option value="heures">heures</option>
            <option value="jours">jours</option>
          </select>
          <span className="muted small">(0 = désactivé)</span>
        </div>
        <label className="check">
          <input type="checkbox" checked={s.onClose} onChange={(e) => save({ ...s, onClose: e.target.checked })} />
          Sauvegarder aussi à la fermeture de l'application
        </label>
      </fieldset>
      <div className="row wrap">
        <span>Conserver les</span>
        <input
          type="number"
          min={1}
          className="narrow"
          value={s.keep}
          onChange={(e) => save({ ...s, keep: Math.max(1, Number(e.target.value) || 1) })}
        />
        <span>dernières sauvegardes</span>
      </div>
      <div className="row wrap">
        <span>Dossier :</span>
        <code className="grow">{s.directory || `${vault.path}/backups`}</code>
        <button className="btn small" onClick={pickDir}>
          Changer…
        </button>
        {s.directory && (
          <button className="btn small ghost" onClick={() => save({ ...s, directory: null })}>
            Par défaut
          </button>
        )}
      </div>
      <div className="row">
        <button className="btn primary" onClick={now} disabled={busy}>
          Sauvegarder maintenant
        </button>
        <button className="btn" onClick={pickArchive} disabled={busy}>
          Restaurer depuis un fichier…
        </button>
      </div>
      {list.length > 0 && (
        <ul className="list">
          {list.map((b) => (
            <li key={b.path} className="list-row">
              <span>
                {fmtDate(b.createdAt)} <span className="muted small">· {fmtSize(b.size)}</span>
              </span>
              <button className="btn small" disabled={busy} onClick={() => setRestoreTarget(b.path)}>
                Restaurer
              </button>
            </li>
          ))}
        </ul>
      )}
      {restoreTarget && (
        <Confirm
          title="Restaurer cette sauvegarde ?"
          message={
            <p>
              Le contenu actuel du coffre (pages et fichiers) sera remplacé par celui de la sauvegarde. Une sauvegarde
              de sécurité de l'état actuel est créée juste avant.
            </p>
          }
          confirmLabel="Restaurer"
          onConfirm={restore}
          onCancel={() => setRestoreTarget(null)}
        />
      )}
    </section>
  );
}

function SecuritySection() {
  const { vault, unlocked, relockAll, fail } = useApp();
  if (!vault) return null;
  const minutes = vault.settings.security?.autoLockMinutes ?? 10;
  const save = (autoLockMinutes: number) =>
    api
      .securitySettingsSet({ autoLockMinutes })
      .then((v) => useApp.setState({ vault: v }))
      .catch(fail);
  return (
    <section className="card">
      <h3>Pages verrouillées</h3>
      <div className="row wrap">
        <span>Reverrouiller après</span>
        <input
          type="number"
          min={0}
          className="narrow"
          value={minutes}
          onChange={(e) => save(Math.max(0, Math.round(Number(e.target.value) || 0)))}
        />
        <span>minutes d'inactivité</span>
        <span className="muted small">(0 = seulement à la fermeture)</span>
      </div>
      <div className="row wrap">
        <button className="btn" disabled={unlocked.size === 0} onClick={() => relockAll().catch(fail)}>
          Tout reverrouiller maintenant
        </button>
        <span className="muted small">
          {unlocked.size === 0 ? "Aucune page déverrouillée." : `${unlocked.size} page(s) déverrouillée(s) pour cette session.`}
        </span>
      </div>
      <p className="muted small">
        Le contenu d'une page verrouillée est chiffré sur le disque (Argon2id + XChaCha20-Poly1305). Sans son mot de passe, il est
        irrécupérable.
      </p>
    </section>
  );
}

function Maintenance() {
  const { fail, toast } = useApp();
  const [report, setReport] = useState<CleanupReport | null>(null);
  const issues = report
    ? report.untrackedFiles.length + report.missingFiles.length + report.orphanedFiles.length + report.brokenRefs.length
    : 0;
  return (
    <section className="card">
      <h3>Nettoyage des fichiers</h3>
      <p className="muted small">
        Vérifie la cohérence entre la base et le dossier <code>files/</code> : fichiers orphelins, fichiers inconnus,
        fichiers manquants et références cassées.
      </p>
      <div className="row">
        <button className="btn" onClick={() => api.filesScan().then(setReport).catch(fail)}>
          Analyser
        </button>
        {report && issues > 0 && (
          <button
            className="btn primary"
            onClick={() =>
              api
                .filesCleanup()
                .then(() => api.filesScan())
                .then((r) => {
                  setReport(r);
                  toast("Nettoyage terminé");
                })
                .catch(fail)
            }
          >
            Nettoyer
          </button>
        )}
      </div>
      {report && (
        <ul className="report">
          <li>Fichiers inutilisés : {report.orphanedFiles.length}</li>
          <li>
            Fichiers inconnus de la base : {report.untrackedFiles.length}
            {report.untrackedFiles.length > 0 && <span className="muted small"> (déplacés dans backups/ au nettoyage)</span>}
          </li>
          <li>Fichiers manquants sur le disque : {report.missingFiles.length}</li>
          <li>
            Références cassées : {report.brokenRefs.length}
            {report.brokenRefs.map((r) => (
              <div key={r.pageId + r.fileId} className="muted small">
                · {r.pageTitle || "Sans titre"} → {r.fileId.slice(0, 12)}…
              </div>
            ))}
          </li>
        </ul>
      )}
    </section>
  );
}
