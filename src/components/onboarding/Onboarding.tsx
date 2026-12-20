import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { t } from "../../i18n";

type Step = "welcome" | "create";

/** Assistant de premier lancement : créer un coffre ou en ouvrir un existant. */
export function Onboarding() {
  const { config, setVault, fail, toast } = useApp();
  const [step, setStep] = useState<Step>("welcome");
  const [parent, setParent] = useState("");
  const [name, setName] = useState(t("Mon coffre"));
  const [busy, setBusy] = useState(false);

  const pickParent = async () => {
    const dir = await open({ directory: true, title: t("Où créer le coffre ?") });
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
      await setVault(await api.vaultOpen(dir));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const sep = parent.includes("\\") ? "\\" : "/";
  const target = parent ? `${parent.replace(/[\\/]$/, "")}${sep}${name.trim()}` : "";

  return (
    <div className="onboarding">
      <div className="onboarding-card">
        <div className="brand">
          {t("Carnet")}<span className="brand-dot">.</span>
        </div>
        {step === "welcome" && (
          <>
            <p className="muted">
              {t("Tes notes restent sur ton ordinateur, dans un")} <strong>{t("coffre")}</strong> {t(": un dossier qui contient la base de données, tes images et tes sauvegardes.")}
            </p>
            <div className="onboarding-actions">
              <button className="btn primary" onClick={() => setStep("create")}>
                {t("Créer un nouveau coffre")}
              </button>
              <button className="btn" onClick={() => openExisting()} disabled={busy}>
                {t("Ouvrir un coffre existant")}
              </button>
            </div>
            {config.vaults.length > 0 && (
              <div className="recent-vaults">
                <h3>{t("Coffres récents")}</h3>
                {config.vaults.map((v) => (
                  <button key={v.path} className="recent-vault" onClick={() => openExisting(v.path)} disabled={busy}>
                    <span className="recent-name">{v.name}</span>
                    <span className="recent-path">{v.path}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {step === "create" && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (parent && name.trim()) create();
            }}
          >
            <label className="field">
              <span>{t("1. Emplacement")}</span>
              <div className="row">
                <input value={parent} readOnly placeholder={t("Choisis un dossier…")} onClick={pickParent} />
                <button type="button" className="btn" onClick={pickParent}>
                  {t("Parcourir…")}
                </button>
              </div>
            </label>
            <label className="field">
              <span>{t("2. Nom du coffre")}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
            </label>
            {target && (
              <p className="muted small">
                {t("Le dossier")} <code>{target}</code> {t("sera créé avec")} <code>vault.db</code>, <code>vault.json</code>,{" "}
                <code>files/</code> et <code>backups/</code>.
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
