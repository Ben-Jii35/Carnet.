// Premier lancement sur téléphone : un carnet local, sans choisir de dossier.
import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { api } from "../../api";
import { useApp } from "../../stores/app";

export function MobileOnboarding() {
  const { config, setVault, fail } = useApp();
  const [busy, setBusy] = useState(false);

  const start = async (thenSync: boolean) => {
    setBusy(true);
    try {
      const parent = await invoke<string>("mobile_vault_parent");
      const existing = `${parent.replace(/\/$/, "")}/Carnet`;
      const v = (await api.vaultIsValid(existing)) ? await api.vaultOpen(existing) : await api.vaultCreate(parent, "Carnet");
      await setVault(v);
      if (thenSync) useApp.getState().setView({ kind: "settings", tab: "experimental" });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mobile-onboarding">
      <div className="onboarding-card">
        <div className="brand">
          Carnet<span className="brand-dot">.</span>
        </div>
        <p className="muted">
          Tes notes sont gardées sur ce téléphone. Pour retrouver celles de ton ordinateur, relie les deux avec la synchro (version de
          test).
        </p>
        <div className="onboarding-actions">
          <button className="btn primary" disabled={busy} onClick={() => start(true)}>
            Relier à mon ordinateur
          </button>
          <button className="btn" disabled={busy} onClick={() => start(false)}>
            Commencer sans synchro
          </button>
        </div>
        {config.vaults.length > 0 && (
          <p className="muted small">
            Déjà ouvert sur ce téléphone : {config.vaults.map((v) => v.name).join(", ")}.
          </p>
        )}
      </div>
    </div>
  );
}
