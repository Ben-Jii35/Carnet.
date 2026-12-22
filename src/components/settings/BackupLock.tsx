import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../../api";
import { useApp } from "../../stores/app";
import { Confirm, Modal } from "../common/Modal";
import { checkPassword, PasswordFields } from "../lock/Lock";
import { t } from "../../i18n";

/** Réglage « Protéger par un mot de passe » des sauvegardes. */
export function BackupLock() {
  const { vault, fail, toast } = useApp();
  const [dialog, setDialog] = useState<"set" | "remove" | null>(null);
  const on = !!vault?.backupProtected;

  const remove = async () => {
    setDialog(null);
    try {
      useApp.setState({ vault: await api.backupProtect(null) });
      toast(t("Les prochaines sauvegardes ne seront plus protégées"));
    } catch (e) {
      fail(e);
    }
  };

  return (
    <div className="stack">
      <label className="check">
        <input type="checkbox" checked={on} onChange={() => setDialog(on ? "remove" : "set")} />
        {t("Protéger les sauvegardes par un mot de passe")}
      </label>
      <p className="muted small">
        {t("Pour les copies gardées sur une clé USB ou dans le cloud : sans le mot de passe, personne ne peut les lire. Sur cet ordinateur, le coffre reste lisible ; pour cacher une page, verrouille-la.")}
      </p>
      {on && (
        <div className="row">
          <button className="btn small" onClick={() => setDialog("set")}>
            {t("Changer le mot de passe…")}
          </button>
        </div>
      )}
      {dialog === "set" && <SetPassword change={on} onClose={() => setDialog(null)} />}
      {dialog === "remove" && (
        <Confirm
          title={t("Ne plus protéger les sauvegardes ?")}
          message={<p>{t("Les prochaines sauvegardes seront lisibles par toute personne qui a le fichier. Celles déjà protégées garderont leur mot de passe : ne l'oublie pas.")}</p>}
          confirmLabel={t("Ne plus protéger")}
          onConfirm={remove}
          onCancel={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function SetPassword({ change, onClose }: { change: boolean; onClose: () => void }) {
  const toast = useApp((s) => s.toast);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = checkPassword(password, confirm);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      useApp.setState({ vault: await api.backupProtect(password) });
      toast(t("Les prochaines sauvegardes seront protégées"));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={change ? t("Changer le mot de passe des sauvegardes") : t("Protéger les sauvegardes")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="lock-warning">
          <strong>{t("Si tu oublies ce mot de passe, tes sauvegardes sont perdues.")}</strong> {t("Personne ne peut les ouvrir à ta place. Note-le ailleurs que sur cet ordinateur.")}
        </div>
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} />
        <p className="muted small">
          {change
            ? t("Les sauvegardes déjà faites gardent leur ancien mot de passe.")
            : t("Les sauvegardes déjà faites restent lisibles sans mot de passe. Supprime-les si elles sont dans un endroit partagé.")}
        </p>
        <label className="check">
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          {t("J'ai compris : mot de passe oublié = sauvegardes perdues.")}
        </label>
        {error && <p className="lock-error">{error}</p>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("Annuler")}
          </button>
          <button type="submit" className="btn primary" disabled={!understood || busy}>
            {change ? t("Changer") : t("Protéger")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Restauration : confirmation, et mot de passe si l'archive vient d'ailleurs ou d'avant un changement. */
export function RestoreDialog({
  locked,
  onRestore,
  onPickPage,
  onClose,
}: {
  locked: boolean;
  onRestore: (password?: string) => Promise<void>;
  /** Ouvre la sauvegarde pour n'y prendre qu'une page. */
  onPickPage: (password?: string) => Promise<void>;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: (password?: string) => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action(locked ? password : undefined);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setPassword("");
      setBusy(false);
    }
  };

  return (
    <Modal title={t("Restaurer cette sauvegarde ?")} onClose={busy ? () => {} : onClose}>
      <form
        className="form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void run(onRestore);
        }}
      >
        <p className="muted">
          {t("Le contenu actuel du coffre (pages et fichiers) sera remplacé par celui de la sauvegarde. Une sauvegarde de sécurité de l'état actuel est créée juste avant.")}
        </p>
        {locked && (
          <label className="field">
            <span>{t("Mot de passe de cette sauvegarde")}</span>
            <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
          </label>
        )}
        {error && <p className="lock-error">{error}</p>}
        <div className="row end wrap">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            {t("Annuler")}
          </button>
          <button type="button" className="btn" onClick={() => void run(onPickPage)} disabled={busy || (locked && !password)}>
            {t("Récupérer une seule page…")}
          </button>
          <button type="submit" className="btn primary" autoFocus={!locked} disabled={busy || (locked && !password)}>
            {busy ? t("Restauration…") : t("Tout restaurer")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
