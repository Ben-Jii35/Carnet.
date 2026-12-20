import { documentDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { api } from "../../api";
import type { KnownVault } from "../../api/types";
import { useApp } from "../../stores/app";
import { Icon } from "../common/Icon";
import { relativeTime } from "../home/format";
import { t } from "../../i18n";

/** Chemin du futur coffre, avec le séparateur du système (\ sous Windows). */
export function vaultTarget(parent: string, name: string): string {
  if (!parent || !name.trim()) return "";
  const sep = parent.includes("\\") ? "\\" : "/";
  return `${parent.replace(/[\\/]+$/, "")}${sep}${name.trim()}`;
}

/** Écran de choix du coffre : au premier lancement, ou pour changer de coffre. */
export function Onboarding() {
  const { config, setVault, fail, toast, vaultPicker } = useApp();
  const [step, setStep] = useState(vaultPicker);
  const [parent, setParent] = useState("");
  const [name, setName] = useState(t("Mon coffre"));
  const [busy, setBusy] = useState(false);
  const [vaults, setVaults] = useState<KnownVault[]>(config.vaults);
  const [missing, setMissing] = useState<Set<string>>(new Set());

  useEffect(() => setVaults(config.vaults), [config.vaults]);

  // Coffres récents déplacés ou supprimés : grisés plutôt qu'une erreur au clic.
  useEffect(() => {
    let alive = true;
    void Promise.all(vaults.map(async (v) => [v.path, await api.vaultIsValid(v.path).catch(() => true)] as const)).then((r) => {
      if (alive) setMissing(new Set(r.filter(([, ok]) => !ok).map(([p]) => p)));
    });
    return () => {
      alive = false;
    };
  }, [vaults]);

  // Emplacement proposé d'office : le dossier Documents.
  useEffect(() => {
    if (step !== "create" || parent) return;
    documentDir()
      .then((d) => setParent((p) => p || d))
      .catch(() => {});
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickParent = async () => {
    const dir = await open({ directory: true, title: t("Où créer le coffre ?"), defaultPath: parent || undefined });
    if (typeof dir === "string") setParent(dir);
  };

  const create = async () => {
    setBusy(true);
    try {
      const v = await api.vaultCreate(parent, name);
      toast(t("Coffre « {0} » créé", v.name));
      await setVault(v);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const openExisting = async (path?: string) => {
    const dir = path ?? (await open({ directory: true, title: t("Ouvrir un coffre Carnet") }));
    if (typeof dir !== "string") return;
    setBusy(true);
    try {
      if (!(await api.vaultIsValid(dir))) {
        toast(t("Ce dossier n'est pas un coffre Carnet (il n'a pas de vault.json)."), "error");
        return;
      }
      await setVault(await api.vaultOpen(dir));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const forget = async (path: string) => {
    try {
      setVaults(await api.vaultForget(path));
    } catch (e) {
      fail(e);
    }
  };

  const target = vaultTarget(parent, name);

  return (
    <div className="onboarding">
      <div className="onboarding-card">
        <div className="brand">
          {t("Carnet")}
          <span className="brand-dot">.</span>
        </div>
        {step !== "create" ? (
          <>
            <p className="muted">
              {t("Tes notes restent sur ton ordinateur, dans un")} <strong>{t("coffre")}</strong>{" "}
              {t(": un dossier qui contient la base de données, tes images et tes sauvegardes.")}
            </p>
            <div className="onboarding-choices">
              <button className="onboarding-choice" onClick={() => setStep("create")} disabled={busy}>
                <Icon name="plus" size={20} />
                <span>
                  <strong>{t("Créer un coffre")}</strong>
                  <span className="muted small">{t("Un nouveau dossier pour tes notes.")}</span>
                </span>
              </button>
              <button className="onboarding-choice" onClick={() => openExisting()} disabled={busy}>
                <Icon name="folder" size={20} />
                <span>
                  <strong>{t("Ouvrir un coffre existant")}</strong>
                  <span className="muted small">{t("Un dossier Carnet déjà sur cet ordinateur.")}</span>
                </span>
              </button>
            </div>
            {vaults.length > 0 && (
              <div className="recent-vaults">
                <h3>{t("Coffres récents")}</h3>
                {vaults.map((v) => {
                  const gone = missing.has(v.path);
                  return (
                    <div key={v.path} className={`recent-vault${gone ? " gone" : ""}`}>
                      <button className="recent-open" onClick={() => openExisting(v.path)} disabled={busy || gone} title={v.path}>
                        <span className="vault-badge">{v.name.slice(0, 1).toUpperCase()}</span>
                        <span className="recent-text">
                          <span className="recent-name">
                            {v.name}
                            <span className="muted small"> · {gone ? t("introuvable") : relativeTime(v.lastOpened)}</span>
                          </span>
                          <span className="recent-path">{v.path}</span>
                        </span>
                      </button>
                      <button className="icon-btn recent-forget" title={t("Retirer de la liste (le dossier n'est pas supprimé)")} aria-label={t("Retirer de la liste")} onClick={() => forget(v.path)}>
                        <Icon name="close" size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (parent && name.trim()) create();
            }}
          >
            <h2 className="onboarding-title">{t("Créer un coffre")}</h2>
            <label className="field">
              <span>{t("Nom du coffre")}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
            </label>
            <label className="field">
              <span>{t("Emplacement")}</span>
              <div className="row">
                <input value={parent} readOnly placeholder={t("Choisis un dossier…")} onClick={pickParent} />
                <button type="button" className="btn" onClick={pickParent}>
                  {t("Parcourir…")}
                </button>
              </div>
            </label>
            {target && (
              <p className="muted small">
                {t("Le dossier")} <code>{target}</code> {t("sera créé avec")} <code>vault.db</code>, <code>vault.json</code>, <code>files/</code> et{" "}
                <code>backups/</code>.
              </p>
            )}
            <div className="row end">
              <button type="button" className="btn ghost" onClick={() => setStep("welcome")}>
                {t("Retour")}
              </button>
              <button type="submit" className="btn primary" disabled={!parent || !name.trim() || busy}>
                {t("Créer le coffre")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
