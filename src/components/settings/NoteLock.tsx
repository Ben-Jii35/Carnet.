import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, errorMessage, type NoteLockStatus } from "../../api";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { NOTES_LOCK } from "../../stores/locks";
import { plural, t } from "../../i18n";
import { Modal } from "../common/Modal";
import { flushAll } from "../editor/autosave";
import { checkPassword, PasswordFields } from "../lock/Lock";

/** Réglage du mot de passe des notes de tâche verrouillées. */
export function NoteLock() {
  const fail = useApp((s) => s.fail);
  const opened = useApp((s) => s.unlocked.has(NOTES_LOCK));
  const [status, setStatus] = useState<NoteLockStatus | null>(null);
  const [dialog, setDialog] = useState<"set" | "change" | "remove" | null>(null);
  const load = useCallback(() => void api.noteLockStatus().then(setStatus).catch(fail), [fail]);
  useEffect(load, [load, opened]);
  const close = () => {
    setDialog(null);
    load();
  };
  return (
    <section className="card">
      <h3>{t("Mot de passe commun")}</h3>
      <p className="muted small">{t("Un seul mot de passe pour les pages, bases et dossiers que tu verrouilles (menu « Options de la page »), et pour les notes de tâche (« Verrouiller » au-dessus des notes). Une page peut aussi garder son propre mot de passe.")}</p>
      <div className="row wrap">
        {status?.defined ? (
          <>
            <button className="btn" onClick={() => setDialog("change")}>
              {t("Changer le mot de passe…")}
            </button>
            <button className="btn ghost danger-text" onClick={() => setDialog("remove")}>
              {t("Retirer le mot de passe…")}
            </button>
            <span className="muted small">
              {status.locked + status.pages
                ? [status.pages && plural(status.pages, "{0} page, base ou dossier", "{0} pages, bases ou dossiers"), status.locked && plural(status.locked, "les notes de {0} tâche", "les notes de {0} tâches")].filter(Boolean).join(t(" et ")) + t(" sous ce mot de passe.")
                : t("Rien n'est encore verrouillé avec ce mot de passe.")}
            </span>
          </>
        ) : (
          <button className="btn primary" disabled={!status} onClick={() => setDialog("set")}>
            {t("Définir un mot de passe…")}
          </button>
        )}
      </div>
      {(dialog === "set" || dialog === "change") && <SetDialog change={dialog === "change"} onClose={close} />}
      {dialog === "remove" && <RemoveDialog count={(status?.locked ?? 0) + (status?.pages ?? 0)} onClose={close} />}
    </section>
  );
}

function SetDialog({ change, onClose }: { change: boolean; onClose: () => void }) {
  const { toast, setUnlocked } = useApp.getState();
  const [old, setOld] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [hint, setHint] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = checkPassword(password, confirm, hint);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await api.noteLockSet(change ? old : null, password, hint.trim() || null);
      setUnlocked(NOTES_LOCK, true);
      toast(change ? t("Mot de passe modifié") : t("Mot de passe commun défini"));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={change ? t("Changer le mot de passe commun") : t("Mot de passe commun")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="lock-warning">
          <strong>{t("Si tu oublies ce mot de passe, tout ce qu'il protège est perdu définitivement.")}</strong> {t("Personne ne peut les récupérer. Les sauvegardes faites avant de verrouiller gardent la version en clair.")}
        </div>
        {change && (
          <label className="field">
            <span>{t("Mot de passe actuel")}</span>
            <input type="password" autoFocus value={old} onChange={(e) => setOld(e.target.value)} />
          </label>
        )}
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} label={change ? t("Nouveau mot de passe") : undefined} />
        <label className="field">
          <span>{t("Indice (facultatif, visible sans mot de passe)")}</span>
          <input value={hint} onChange={(e) => setHint(e.target.value)} />
        </label>
        {!change && (
          <label className="check">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
            {t("J'ai compris : mot de passe oublié = contenu perdu.")}
          </label>
        )}
        {error && <p className="lock-error">{error}</p>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("Annuler")}
          </button>
          <button type="submit" className="btn primary" disabled={busy || (change ? !old : !understood)}>
            {busy ? t("Vérification…") : change ? t("Changer") : t("Définir")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RemoveDialog({ count, onClose }: { count: number; onClose: () => void }) {
  const { toast, setUnlocked } = useApp.getState();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await flushAll();
      await api.noteLockRemove(password);
      setUnlocked(NOTES_LOCK, false);
      await Promise.all([useAgenda.getState().loadTasks(), useApp.getState().refreshPages()]);
      toast(t("Mot de passe commun retiré"));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={t("Retirer le mot de passe commun")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="muted">{count ? plural(count, "{0} élément verrouillé sera remis en clair dans le coffre.", "{0} éléments verrouillés seront remis en clair dans le coffre : pages, bases, dossiers et notes de tâche.") : t("Rien n'est verrouillé avec ce mot de passe : rien d'autre ne change.")}</p>
        <label className="field">
          <span>{t("Mot de passe")}</span>
          <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="lock-error">{error}</p>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("Annuler")}
          </button>
          <button type="submit" className="btn danger" disabled={busy || !password}>
            {busy ? t("Déchiffrement…") : t("Retirer")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
