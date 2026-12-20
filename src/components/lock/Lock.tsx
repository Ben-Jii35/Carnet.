import { useEffect, useState, type FormEvent } from "react";
import { api, errorMessage } from "../../api";
import type { PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Icon } from "../common/Icon";
import { Modal } from "../common/Modal";
import { t } from "../../i18n";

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
      setUnlocked(page.id, true);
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
      <p className="lock-title">{t("Cette page est verrouillée")}</p>
      <form className="lock-form" onSubmit={submit}>
        <input
          type="password"
          autoFocus
          placeholder={t("Mot de passe")}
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

function PasswordFields({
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

function check(password: string, confirm: string): string | null {
  if ([...password].length < MIN) return t("Le mot de passe doit faire au moins {0} caractères.", MIN);
  if (password !== confirm) return t("Les deux mots de passe ne correspondent pas.");
  return null;
}

/** Verrouiller une page : mot de passe, indice et avertissement explicite. */
export function EnableLockDialog({ page, onClose }: { page: PageMeta; onClose: () => void }) {
  const { upsertPage, setUnlocked, toast } = useApp();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [hint, setHint] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = check(password, confirm);
    if (problem) return setError(problem);
    if (hint && password.toLowerCase().includes(hint.toLowerCase())) return setError(t("L'indice ne doit pas contenir le mot de passe."));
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
        <p className="muted small">
          {t("Le contenu, les images et les pièces jointes sont chiffrés (Argon2id + XChaCha20-Poly1305). Le titre et l'icône restent visibles dans la barre latérale ; une éventuelle couverture est retirée. La page n'apparaît plus dans la recherche et n'est jamais envoyée à l'IA. Les sauvegardes faites avant le verrouillage contiennent encore la version en clair.")}
        </p>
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

export function ChangePasswordDialog({ page, onClose }: { page: PageMeta; onClose: () => void }) {
  const toast = useApp((s) => s.toast);
  const [old, setOld] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = check(password, confirm);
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
    <Modal title={t("Changer le mot de passe")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>{t("Mot de passe actuel")}</span>
          <input type="password" autoFocus value={old} onChange={(e) => setOld(e.target.value)} />
        </label>
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} label={t("Nouveau mot de passe")} />
        <label className="field">
          <span>{t("Nouvel indice (facultatif)")}</span>
          <input value={hint} onChange={(e) => setHint(e.target.value)} />
        </label>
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
      setUnlocked(page.id, false);
      upsertPage(p);
      toast(t("Verrou retiré : la page est de nouveau en clair"));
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
          {t("Le contenu et les fichiers de «")} {displayTitle(page)} {t("» seront déchiffrés et enregistrés en clair dans le coffre.")}
        </p>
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
            {busy ? t("Déchiffrement…") : t("Retirer le verrou")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
