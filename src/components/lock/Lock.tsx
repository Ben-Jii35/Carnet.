import { useEffect, useState, type FormEvent } from "react";
import { api, errorMessage } from "../../api";
import type { NoteLockStatus, PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { isBox, lockKey, NOTES_LOCK } from "../../stores/locks";
import { displayTitle } from "../../stores/tree";
import { Icon } from "../common/Icon";
import { Modal } from "../common/Modal";
import { t } from "../../i18n";
import { hintRevealsPassword } from "./hint";

const MIN = 8;

/** Écran affiché à la place du contenu d'une page verrouillée. */
export function LockScreen({ page }: { page: PageMeta }) {
  const setUnlocked = useApp((s) => s.setUnlocked);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    api.lockHint(page.id).then(setHint).catch(() => setHint(null));
  }, [page.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setBusy(true);
    setError(null);
    try {
      await api.lockUnlock(page.id, password);
      setUnlocked(lockKey(page), true);
      // Ce qui est arrivé dans un dossier verrouillé pendant qu'il était fermé vient d'être chiffré.
      if (page.sharedLock) void useApp.getState().refreshPages();
    } catch (err) {
      setError(errorMessage(err));
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lock-screen">
      <Icon name="lock" size={28} />
      <p className="lock-title">{page.kind === "folder" ? t("Ce dossier est verrouillé") : page.kind === "database" ? t("Cette base est verrouillée") : t("Cette page est verrouillée")}</p>
      <form className="lock-form" onSubmit={submit}>
        <input
          type="password"
          autoFocus
          placeholder={page.sharedLock ? t("Mot de passe commun") : t("Mot de passe")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
          aria-label={t("Mot de passe")}
        />
        <button className="btn primary" type="submit" disabled={busy || !password}>
          {busy ? t("Vérification…") : t("Déverrouiller")}
        </button>
      </form>
      {error && <p className="lock-error">{error}</p>}
      {hint &&
        (showHint ? (
          <p className="muted small">{t("Indice :")} {hint}</p>
        ) : (
          <button className="ghost-action" onClick={() => setShowHint(true)}>
            {t("Afficher l'indice")}
          </button>
        ))}
    </div>
  );
}

export function PasswordFields({
  password, confirm, onPassword, onConfirm, label = t("Mot de passe"),
}: { password: string; confirm: string; onPassword: (v: string) => void; onConfirm: (v: string) => void; label?: string }) {
  return (
    <>
      <label className="field">
        <span>{label}</span>
        <input type="password" autoFocus value={password} onChange={(e) => onPassword(e.target.value)} />
        <small className="muted">{t("Au moins")} {MIN} {t("caractères. Une phrase de plusieurs mots est plus sûre et plus facile à retenir.")}</small>
      </label>
      <label className="field">
        <span>{t("Confirmer")}</span>
        <input type="password" value={confirm} onChange={(e) => onConfirm(e.target.value)} />
      </label>
    </>
  );
}

export function checkPassword(password: string, confirm: string, hint = ""): string | null {
  if ([...password].length < MIN) return t("Le mot de passe doit faire au moins {0} caractères.", MIN);
  if (password !== confirm) return t("Les deux mots de passe ne correspondent pas.");
  if (hintRevealsPassword(hint, password)) return t("L'indice ne doit pas contenir le mot de passe.");
  return null;
}

/** Verrouiller une page, une base ou un dossier : avec le mot de passe commun, ou le sien pour une page. */
export function EnableLockDialog({ page, onClose }: { page: PageMeta; onClose: () => void }) {
  const [own, setOwn] = useState(false);
  return own ? <OwnLockDialog page={page} onClose={onClose} /> : <CommonLockDialog page={page} onClose={onClose} onOwn={isBox(page) ? undefined : () => setOwn(true)} />;
}

const LOCKED_PARTS = {
  folder: t("Tout ce que contient ce dossier sera chiffré, y compris ce que tu y ajouteras. Les titres restent visibles."),
  database: t("Les fiches et leurs colonnes seront chiffrées, et l'historique de la base effacé. Le nom de la base, des colonnes et des fiches reste visible. Ses dates ne vont plus dans le calendrier."),
  page: t("Le contenu et les fichiers de la page seront chiffrés, et son historique effacé. Le titre reste visible."),
};

/** Le mot de passe commun se choisit la première fois, puis se tape une fois par session. */
function CommonLockDialog({ page, onClose, onOwn }: { page: PageMeta; onClose: () => void; onOwn?: () => void }) {
  const { upsertPage, setUnlocked, refreshPages, toast, fail } = useApp.getState();
  const opened = useApp((s) => s.unlocked.has(NOTES_LOCK));
  const [status, setStatus] = useState<NoteLockStatus | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [hint, setHint] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void api.noteLockStatus().then(setStatus).catch(fail), [fail]);
  if (!status) return null;
  const first = !status.defined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = first ? checkPassword(password, confirm, hint) : null;
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const { flushAll } = await import("../editor/autosave");
      await flushAll();
      if (first) await api.noteLockSet(null, password, hint.trim() || null);
      else if (!opened) await api.noteLockUnlock(password);
      setUnlocked(NOTES_LOCK, true);
      if (first) setStatus({ ...status, defined: true });
      const p = await api.lockShare(page.id);
      // Celle qui avait son mot de passe ne s'ouvre plus qu'avec le commun.
      if (page.isLocked) setUnlocked(page.id, false);
      upsertPage(p);
      if (isBox(page)) await refreshPages();
      toast(page.kind === "folder" ? t("Dossier verrouillé et chiffré") : page.kind === "database" ? t("Base verrouillée et chiffrée") : t("Page verrouillée et chiffrée"));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={page.isLocked ? t("Utiliser le mot de passe commun") : page.kind === "folder" ? t("Verrouiller le dossier") : page.kind === "database" ? t("Verrouiller la base") : t("Verrouiller la page")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {!page.isLocked && <p className="muted">{LOCKED_PARTS[page.kind === "folder" || page.kind === "database" ? page.kind : "page"]}</p>}
        {first ? (
          <>
            <p className="muted">{t("Choisis le mot de passe commun : il ouvrira tout ce que tu verrouilles, notes de tâche comprises.")}</p>
            <div className="lock-warning">
              <strong>{t("Si tu oublies ce mot de passe, tout ce qu'il protège est perdu définitivement.")}</strong> {t("Personne ne peut le récupérer, pas même avec une sauvegarde : elle contient les pages chiffrées.")}
            </div>
            <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} />
            <label className="field">
              <span>{t("Indice (facultatif, visible sans mot de passe)")}</span>
              <input value={hint} onChange={(e) => setHint(e.target.value)} />
            </label>
            <label className="check">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              {t("J'ai compris : mot de passe oublié = contenu perdu.")}
            </label>
          </>
        ) : opened ? (
          <p className="muted">{t("Le mot de passe commun l'ouvrira. Il est déjà entré pour cette session.")}</p>
        ) : (
          <label className="field">
            <span>{t("Mot de passe commun")}</span>
            <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
            {status.hint && <small className="muted">{t("Indice :")} {status.hint}</small>}
          </label>
        )}
        {onOwn && !page.isLocked && (
          <button type="button" className="ghost-action lock-own" onClick={onOwn}>
            {t("Choisir un mot de passe pour cette page seulement")}
          </button>
        )}
        {error && <p className="lock-error">{error}</p>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("Annuler")}
          </button>
          <button type="submit" className="btn primary" autoFocus={opened} disabled={busy || (first ? !understood : !opened && !password)}>
            {busy ? t("Chiffrement…") : page.isLocked ? t("Utiliser") : t("Verrouiller")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Mot de passe d'une seule page, avec indice et avertissement explicite. */
function OwnLockDialog({ page, onClose }: { page: PageMeta; onClose: () => void }) {
  const { upsertPage, setUnlocked, toast } = useApp();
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
      const { flushAll } = await import("../editor/autosave");
      await flushAll();
      const p = await api.lockEnable(page.id, password, hint.trim() || null);
      setUnlocked(page.id, true);
      upsertPage(p);
      toast(t("Page verrouillée et chiffrée"));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t("Verrouiller la page")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="lock-warning">
          <strong>{t("Si tu oublies ce mot de passe, le contenu de cette page est perdu définitivement.")}</strong> {t("Personne ne peut le récupérer, pas même avec une sauvegarde : elle contient la page chiffrée.")}
        </div>
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} />
        <label className="field">
          <span>{t("Indice (facultatif, visible sans mot de passe)")}</span>
          <input value={hint} onChange={(e) => setHint(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          {t("J'ai compris : mot de passe oublié = contenu perdu.")}
        </label>
        {error && <p className="lock-error">{error}</p>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("Annuler")}
          </button>
          <button type="submit" className="btn primary" disabled={!understood || busy}>
            {busy ? t("Chiffrement…") : t("Verrouiller")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Change le mot de passe de la page, ou le mot de passe commun si c'est lui qui la protège. */
export function ChangePasswordDialog({ page, onClose }: { page: PageMeta; onClose: () => void }) {
  const [common, setCommon] = useState(false);
  return common ? <CommonLockDialog page={page} onClose={onClose} /> : <ChangeForm page={page} onClose={onClose} onCommon={page.sharedLock ? undefined : () => setCommon(true)} />;
}

function ChangeForm({ page, onClose, onCommon }: { page: PageMeta; onClose: () => void; onCommon?: () => void }) {
  const toast = useApp((s) => s.toast);
  const [old, setOld] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = checkPassword(password, confirm, hint);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await api.lockChangePassword(page.id, old, password, hint.trim() || null);
      toast(t("Mot de passe modifié"));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={page.sharedLock ? t("Changer le mot de passe commun") : t("Changer le mot de passe")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {page.sharedLock && <p className="muted">{t("Il change pour tout ce qu'il protège : pages, bases, dossiers et notes de tâche.")}</p>}
        <label className="field">
          <span>{t("Mot de passe actuel")}</span>
          <input type="password" autoFocus value={old} onChange={(e) => setOld(e.target.value)} />
        </label>
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} label={t("Nouveau mot de passe")} />
        <label className="field">
          <span>{t("Nouvel indice (facultatif)")}</span>
          <input value={hint} onChange={(e) => setHint(e.target.value)} />
        </label>
        {onCommon && (
          <button type="button" className="ghost-action lock-own" onClick={onCommon}>
            {t("Utiliser plutôt le mot de passe commun")}
          </button>
        )}
        {error && <p className="lock-error">{error}</p>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("Annuler")}
          </button>
          <button type="submit" className="btn primary" disabled={busy || !old}>
            {busy ? t("Modification…") : t("Changer")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function DisableLockDialog({ page, onClose }: { page: PageMeta; onClose: () => void }) {
  const { upsertPage, setUnlocked, toast } = useApp();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { flushAll } = await import("../editor/autosave");
      await flushAll();
      const p = await api.lockDisable(page.id, password);
      // Le mot de passe commun vient d'être entré : il reste ouvert pour les autres pages.
      setUnlocked(lockKey(page), !!page.sharedLock);
      upsertPage(p);
      if (isBox(page)) await useApp.getState().refreshPages();
      toast(isBox(page) ? t("Verrou retiré : tout son contenu est de nouveau en clair") : t("Verrou retiré : la page est de nouveau en clair"));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t("Retirer le verrou")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="muted">
          {isBox(page)
            ? t("Tout ce que contient « {0} » sera déchiffré et enregistré en clair dans le coffre, y compris les pages verrouillées une par une avec le mot de passe commun.", displayTitle(page))
            : <>{t("Le contenu et les fichiers de «")} {displayTitle(page)} {t("» seront déchiffrés et enregistrés en clair dans le coffre.")}</>}
        </p>
        <label className="field">
          <span>{page.sharedLock ? t("Mot de passe commun") : t("Mot de passe")}</span>
          <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="lock-error">{error}</p>}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("Annuler")}
          </button>
          <button type="submit" className="btn danger" disabled={busy || !password}>
            {busy ? t("Déchiffrement…") : t("Retirer le verrou")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
