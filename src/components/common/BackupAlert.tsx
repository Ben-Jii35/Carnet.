import { useState } from "react";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { t as tl } from "../../i18n";

/** Alerte qui reste affichée tant qu'une sauvegarde automatique du coffre ouvert a échoué. */
export function BackupAlert() {
  const failure = useApp((s) => s.config.backupFailure);
  const vault = useApp((s) => s.vault);
  const [hidden, setHidden] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  if (!failure || !vault || failure.vaultPath !== vault.path || !vault.settings.backup.enabled || hidden === failure.at) return null;

  const retry = async () => {
    setBusy(true);
    try {
      await api.backupNow();
      useApp.getState().setBackupFailure(null);
      useApp.getState().toast(tl("Sauvegarde réussie"));
    } catch (e) {
      useApp.getState().fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="toast backup-alert" role="alert">
      <div className="backup-alert-text">
        <strong>{tl("La sauvegarde automatique a échoué")}</strong>
        <span>{failure.message}</span>
      </div>
      <button type="button" className="toast-action" disabled={busy} onClick={() => void retry()}>
        {tl("Réessayer")}
      </button>
      <button type="button" className="toast-action" onClick={() => useApp.getState().setView({ kind: "settings", tab: "vault" })}>
        {tl("Réglages")}
      </button>
      <button type="button" className="toast-action" onClick={() => setHidden(failure.at)}>
        {tl("Masquer")}
      </button>
    </div>
  );
}
