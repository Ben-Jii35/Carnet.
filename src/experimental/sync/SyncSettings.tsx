// Réglages « Expérimental » : interrupteur de la synchro et son écran de configuration.
import "../experimental.css";
import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../../stores/app";
import { useExperimental } from "../flags";
import { syncApi, type DeviceInfo, type SpaceMeta, type SyncStatus, type TransportConfig } from "./api";
import { syncNow, useSyncRun } from "./runtime";
import { isMobile } from "../mobile/mobile";

const INTERVALS = [
  { v: 0, label: "À la main seulement" },
  { v: 1, label: "Toutes les minutes" },
  { v: 5, label: "Toutes les 5 minutes" },
  { v: 15, label: "Toutes les 15 minutes" },
  { v: 60, label: "Toutes les heures" },
];

function ago(ms: number | null): string {
  if (!ms) return "jamais";
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return new Date(ms).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

export function ExperimentalSettings() {
  const { sync, set } = useExperimental();
  const { fail } = useApp();
  const toggle = async (on: boolean) => {
    if (!on) {
      // Couper l'option coupe aussi la synchro sur cet appareil.
      await syncApi.disable().catch(() => undefined);
    }
    set({ sync: on });
  };
  return (
    <>
      <section className="card">
        <h3>Fonctions en test</h3>
        <p className="muted small">
          Ces fonctions sont en cours d'essai : elles peuvent changer ou disparaître. Fais une sauvegarde du coffre avant de les activer.
        </p>
        <label className="check">
          <input type="checkbox" checked={sync} onChange={(e) => toggle(e.target.checked).catch(fail)} />
          Synchro entre appareils (ordinateurs et téléphone)
        </label>
      </section>
      {sync && <SyncSection />}
    </>
  );
}

function SyncSection() {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const reload = useCallback(() => syncApi.status().then(setStatus).catch(useApp.getState().fail), []);
  useEffect(() => {
    void reload();
  }, [reload]);
  if (!status) return null;
  return status.enabled ? <SyncActive status={status} onChange={setStatus} reload={reload} /> : <SyncSetup onDone={setStatus} defaultName={status.deviceName} />;
}

function SyncSetup({ onDone, defaultName }: { onDone: (s: SyncStatus) => void; defaultName: string }) {
  const { fail } = useApp();
  const [kind, setKind] = useState<"folder" | "webdav">(isMobile ? "webdav" : "folder");
  const [path, setPath] = useState("");
  const [url, setUrl] = useState("");
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [spaces, setSpaces] = useState<SpaceMeta[] | null>(null);
  const [join, setJoin] = useState<string | null>(null);
  const [phrase, setPhrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);

  const transport = (): TransportConfig =>
    kind === "folder" ? { kind, path: path.trim() } : { kind, url: url.trim(), username: user.trim(), password: pass };
  const ready = kind === "folder" ? !!path.trim() : !!url.trim();
  const reset = () => {
    setSpaces(null);
    setJoin(null);
  };

  const pick = async () => {
    const d = await open({ directory: true, title: "Dossier partagé pour la synchro" });
    if (typeof d === "string") {
      setPath(d);
      reset();
    }
  };

  const look = async () => {
    setBusy(true);
    try {
      const found = await syncApi.probe(transport());
      setSpaces(found);
      setJoin(found[0]?.id ?? null);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const activate = async () => {
    setBusy(true);
    try {
      onDone(await syncApi.setup(transport(), phrase, join, name));
      void syncNow(true);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const creating = spaces !== null && join === null;
  const phraseOk = phrase.length >= 8 && (!creating || phrase === confirm);

  return (
    <section className="card">
      <h3>Configurer la synchro</h3>
      <p className="muted small">
        Chaque appareil dépose ses modifications, chiffrées, dans un emplacement partagé ; les autres les rejouent. Aucun serveur Carnet :
        un dossier synchronisé par Syncthing, Dropbox ou Drive suffit, ou un serveur WebDAV (Nextcloud…), plus pratique sur téléphone.
      </p>
      {isMobile && (
        <p className="muted small">
          Sur téléphone, utilise WebDAV : l'ordinateur doit pointer vers le même dossier WebDAV (ou un dossier synchronisé avec lui).
        </p>
      )}
      <div className="row wrap" hidden={isMobile}>
        <label className="check">
          <input type="radio" checked={kind === "folder"} onChange={() => (setKind("folder"), reset())} /> Dossier partagé
        </label>
        <label className="check">
          <input type="radio" checked={kind === "webdav"} onChange={() => (setKind("webdav"), reset())} /> WebDAV
        </label>
      </div>
      {kind === "folder" ? (
        <label className="field">
          <span>Dossier</span>
          <div className="row">
            <input value={path} onChange={(e) => (setPath(e.target.value), reset())} placeholder="/home/moi/Syncthing/Carnet" />
            <button className="btn" onClick={() => pick().catch(fail)}>
              Choisir…
            </button>
          </div>
        </label>
      ) : (
        <>
          <label className="field">
            <span>Adresse du dossier WebDAV</span>
            <input
              value={url}
              onChange={(e) => (setUrl(e.target.value), reset())}
              placeholder="https://cloud.exemple.fr/remote.php/dav/files/moi/Carnet"
              inputMode="url"
              autoCapitalize="off"
            />
          </label>
          <div className="row wrap">
            <label className="field">
              <span>Identifiant</span>
              <input value={user} onChange={(e) => (setUser(e.target.value), reset())} autoCapitalize="off" />
            </label>
            <label className="field">
              <span>Mot de passe (d'application de préférence)</span>
              <input type="password" value={pass} onChange={(e) => (setPass(e.target.value), reset())} />
            </label>
          </div>
        </>
      )}
      {spaces === null ? (
        <div className="row">
          <button className="btn primary" disabled={!ready || busy} onClick={look}>
            {busy ? "Connexion…" : "Continuer"}
          </button>
        </div>
      ) : (
        <>
          {spaces.length > 0 && (
            <div className="field">
              <span>Cet emplacement contient déjà des coffres synchronisés</span>
              {spaces.map((s) => (
                <label key={s.id} className="check">
                  <input type="radio" checked={join === s.id} onChange={() => setJoin(s.id)} /> Rejoindre « {s.name} »
                </label>
              ))}
              <label className="check">
                <input type="radio" checked={join === null} onChange={() => setJoin(null)} /> Créer une nouvelle synchro pour ce coffre
              </label>
            </div>
          )}
          {join !== null && (
            <p className="muted small">
              Les pages de ce coffre et celles du coffre rejoint seront fusionnées. Pour un nouvel appareil, pars d'un coffre vide.
            </p>
          )}
          <label className="field">
            <span>{creating ? "Phrase secrète (8 caractères ou plus)" : "Phrase secrète de la synchro"}</span>
            <input type="password" value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="new-password" />
          </label>
          {creating && (
            <label className="field">
              <span>Confirmer la phrase secrète</span>
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
            </label>
          )}
          {creating && (
            <p className="muted small">
              Elle chiffre tout ce qui quitte cet appareil. Note-la : sans elle, un autre appareil ne peut pas rejoindre la synchro.
            </p>
          )}
          <label className="field">
            <span>Nom de cet appareil</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </label>
          <div className="row">
            <button className="btn primary" disabled={!phraseOk || busy} onClick={activate}>
              {busy ? "Activation…" : join ? "Rejoindre" : "Activer la synchro"}
            </button>
            <button className="btn ghost" disabled={busy} onClick={reset}>
              Retour
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function SyncActive({ status, onChange, reload }: { status: SyncStatus; onChange: (s: SyncStatus) => void; reload: () => void }) {
  const { fail } = useApp();
  const { busy, last, error } = useSyncRun();
  const [devices, setDevices] = useState<DeviceInfo[] | null>(null);
  const [name, setName] = useState(status.deviceName);

  useEffect(() => {
    syncApi.devices().then(setDevices).catch(() => setDevices([]));
  }, [last?.at]);
  useEffect(() => {
    if (last) reload();
  }, [last?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const where = status.transport?.kind === "webdav" ? status.transport.url : status.transport?.path;
  const err = error ?? status.lastError;
  return (
    <>
      <section className="card">
        <h3>Synchro</h3>
        <p className="small">
          {busy ? "Synchronisation…" : `Dernière synchro : ${ago(status.lastSync)}`}
          {err && !busy && <span className="sync-error"> · {err}</span>}
        </p>
        <p className="muted small">
          {status.transport?.kind === "webdav" ? "WebDAV" : "Dossier"} : <code>{where}</code>
        </p>
        <div className="row wrap">
          <button className="btn primary" disabled={busy} onClick={() => void syncNow(true)}>
            Synchroniser maintenant
          </button>
          <select
            value={status.intervalMinutes}
            onChange={(e) => syncApi.options(Number(e.target.value), null).then(onChange).catch(fail)}
          >
            {INTERVALS.map((i) => (
              <option key={i.v} value={i.v}>
                {i.label}
              </option>
            ))}
          </select>
        </div>
        <label className="field">
          <span>Nom de cet appareil</span>
          <div className="row">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            <button
              className="btn"
              disabled={!name.trim() || name === status.deviceName}
              onClick={() => syncApi.options(null, name).then(onChange).catch(fail)}
            >
              Renommer
            </button>
          </div>
        </label>
      </section>
      <section className="card">
        <h3>Appareils</h3>
        {devices === null ? (
          <p className="muted small">Chargement…</p>
        ) : devices.length === 0 ? (
          <p className="muted small">Aucun appareil pour l'instant.</p>
        ) : (
          <ul className="sync-list">
            {devices.map((d) => (
              <li key={d.id}>
                <span>
                  {d.name}
                  {d.id === status.deviceId && <span className="muted"> (cet appareil)</span>}
                </span>
                <span className="muted small">{ago(d.lastSync)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {status.conflicts.length > 0 && (
        <section className="card">
          <h3>Conflits récents</h3>
          <p className="muted small">
            Une même donnée a été modifiée sur deux appareils. La version la plus récente est gardée ; pour une page, l'autre version est
            dans son historique.
          </p>
          <ul className="sync-list">
            {status.conflicts.map((c, i) => (
              <li key={i}>
                <span>
                  {c.label || "(sans titre)"} <span className="muted small">— avec {c.other}</span>
                </span>
                <span className="muted small">{c.kept === "local" ? "gardé : cet appareil" : "gardé : l'autre"}</span>
              </li>
            ))}
          </ul>
          <div className="row">
            <button className="btn ghost" onClick={() => syncApi.clearConflicts().then(reload).catch(fail)}>
              Effacer la liste
            </button>
          </div>
        </section>
      )}
      <section className="card">
        <h3>Arrêter</h3>
        <p className="muted small">
          Coupe la synchro sur cet appareil. Le coffre et l'emplacement partagé restent intacts ; tu pourras la réactiver plus tard.
        </p>
        <div className="row">
          <button
            className="btn"
            onClick={() =>
              syncApi
                .disable()
                .then(() => syncApi.status())
                .then(onChange)
                .catch(fail)
            }
          >
            Désactiver sur cet appareil
          </button>
        </div>
      </section>
    </>
  );
}
