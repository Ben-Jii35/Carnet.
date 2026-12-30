import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, errorMessage, type NoteLockStatus, type Task } from "../../api";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { NOTES_LOCK } from "../../stores/locks";
import { t } from "../../i18n";
import { Icon } from "../common/Icon";
import { flush, schedule } from "../editor/autosave";

/** Notes d'une tâche, en clair ou verrouillées par le mot de passe des Paramètres. */
export function TaskNotes({ task }: { task: Task }) {
  const { updateTask, loadTasks } = useAgenda.getState();
  const { fail, setUnlocked, setView, toast } = useApp.getState();
  const opened = useApp((s) => s.unlocked.has(NOTES_LOCK));
  const [status, setStatus] = useState<NoteLockStatus | null>(null);
  const [text, setText] = useState(task.notes);
  /** Notes verrouillées, une fois lues. */
  const [secret, setSecret] = useState<string | null>(null);
  /** Verrouiller demande d'abord le mot de passe, ou d'en définir un. */
  const [asking, setAsking] = useState(false);
  const locked = task.notesLocked;

  useEffect(() => setText(task.notes), [task.id, locked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setAsking(false), [task.id]);
  useEffect(() => void api.noteLockStatus().then(setStatus).catch(fail), [task.id, locked, opened, fail]);
  useEffect(() => {
    setSecret(null);
    if (!locked || !opened) return;
    let alive = true;
    // Les dernières frappes d'abord, si on rouvre la même tâche aussitôt.
    flush(`note:${task.id}`)
      .catch(() => {})
      .then(() => api.taskNotesRead(task.id))
      .then((s) => alive && setSecret(s))
      .catch(fail);
    return () => {
      alive = false;
      void flush(`note:${task.id}`).catch(fail);
    };
  }, [task.id, locked, opened, fail]);

  const setLocked = async (on: boolean) => {
    try {
      // Dernières frappes : dans la version en clair, elles ne sont enregistrées qu'en quittant le champ.
      if (on && text !== task.notes) await updateTask(task.id, { notes: text });
      await flush(`note:${task.id}`);
      await api.taskNotesLock(task.id, on);
      await loadTasks();
      setAsking(false);
      toast(on ? t("Notes verrouillées et chiffrées") : t("Notes remises en clair"));
    } catch (e) {
      fail(e);
    }
  };
  const relock = async () => {
    try {
      await flush(`note:${task.id}`);
      await api.lockLock(NOTES_LOCK);
    } catch (e) {
      return fail(e);
    }
    setUnlocked(NOTES_LOCK, false);
  };
  const onOpened = useCallback(() => setUnlocked(NOTES_LOCK, true), [setUnlocked]);

  const head = (actions?: React.ReactNode) => (
    <div className="notes-head">
      <span className="field-label">{t("Notes")}</span>
      {actions}
    </div>
  );

  if (locked && !opened)
    return (
      <div className="task-notes">
        {head()}
        <div className="notes-locked">
          <p>
            <Icon name="lock" size={15} /> {t("Notes verrouillées")}
          </p>
          <NotePassword hint={status?.hint ?? null} label={t("Ouvrir")} onOpened={onOpened} />
        </div>
      </div>
    );

  if (locked)
    return (
      <div className="task-notes">
        {head(
          <>
            <span className="badge locked">
              <Icon name="lock" size={11} /> {t("Chiffrées")}
            </span>
            <span className="grow" />
            <button className="link-btn" onClick={() => void setLocked(false)}>
              {t("Retirer le verrou")}
            </button>
            <button className="link-btn" onClick={() => void relock()}>
              {t("Refermer")}
            </button>
          </>,
        )}
        <textarea
          className="input notes"
          aria-label={t("Notes")}
          rows={6}
          disabled={secret === null}
          value={secret ?? ""}
          onChange={(e) => {
            const notes = e.target.value;
            setSecret(notes);
            schedule(`note:${task.id}`, () => api.taskNotesWrite(task.id, notes), 500);
          }}
        />
      </div>
    );

  return (
    <div className="task-notes">
      {head(
        <>
          <span className="grow" />
          <button className="link-btn notes-lock" aria-expanded={asking} onClick={() => (opened ? void setLocked(true) : setAsking(!asking))}>
            <Icon name="lock" size={12} /> {t("Verrouiller")}
          </button>
        </>,
      )}
      {asking && (
        <div className="notes-locked">
          {status?.defined ? (
            <>
              <p className="muted small">{t("Le mot de passe des notes, défini dans les Paramètres.")}</p>
              <NotePassword
                hint={status.hint}
                label={t("Verrouiller")}
                onOpened={() => {
                  onOpened();
                  void setLocked(true);
                }}
              />
            </>
          ) : (
            <>
              <p className="muted small">{t("Choisis d'abord un mot de passe. Il ouvrira les notes verrouillées de toutes tes tâches.")}</p>
              <button className="btn small primary" onClick={() => setView({ kind: "settings", tab: "security" })}>
                {t("Définir dans les Paramètres")}
              </button>
            </>
          )}
        </div>
      )}
      <textarea className="input notes" aria-label={t("Notes")} placeholder={t("Notes")} value={text} rows={6} onChange={(e) => setText(e.target.value)} onBlur={() => text !== task.notes && updateTask(task.id, { notes: text })} />
    </div>
  );
}

/** Demande le mot de passe des notes. */
function NotePassword({ hint, label, onOpened }: { hint: string | null; label: string; onOpened: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.noteLockUnlock(password);
      onOpened();
    } catch (err) {
      setError(errorMessage(err));
      setPassword("");
      setBusy(false);
    }
  };
  return (
    <>
      <form className="lock-form" onSubmit={submit}>
        <input type="password" autoFocus placeholder={t("Mot de passe")} aria-label={t("Mot de passe des notes")} value={password} disabled={busy} onChange={(e) => setPassword(e.target.value)} />
        <button className="btn primary small" disabled={busy || !password}>
          {busy ? t("Vérification…") : label}
        </button>
      </form>
      {error && (
        <p className="lock-error" role="alert">
          {error}
        </p>
      )}
      {hint &&
        (showHint ? (
          <p className="muted small">
            {t("Indice :")} {hint}
          </p>
        ) : (
          <button className="link-btn" onClick={() => setShowHint(true)}>
            {t("Afficher l'indice")}
          </button>
        ))}
    </>
  );
}
