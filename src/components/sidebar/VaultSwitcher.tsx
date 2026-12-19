import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";

/** Nom du coffre courant + bascule vers un autre coffre. */
export function VaultSwitcher() {
  const { vault, config, setVault, fail } = useApp();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  if (!vault) return null;

  const switchTo = (path: string) => api.vaultOpen(path).then(setVault).catch(fail);

  const items: MenuItem[] = [
    ...config.vaults
      .filter((v) => v.path !== vault.path)
      .map((v) => ({ label: `↪ ${v.name}`, onClick: () => switchTo(v.path) })),
    {
      label: "Ouvrir un autre coffre…",
      onClick: async () => {
        const dir = await open({ directory: true, title: "Ouvrir un coffre Carnet" });
        if (typeof dir === "string") switchTo(dir);
      },
    },
    { label: "Créer un nouveau coffre…", onClick: () => api.vaultClose().then(() => setVault(null)).catch(fail) },
  ];

  return (
    <>
      <button
        className="vault-switcher"
        title={vault.path}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({ x: r.left + 8, y: r.bottom + 4 });
        }}
      >
        <span className="vault-badge">{vault.name.slice(0, 1).toUpperCase()}</span>
        <span className="vault-name">{vault.name}</span>
        <span className="muted">⌄</span>
      </button>
      {menu && <ContextMenu {...menu} items={items} onClose={() => setMenu(null)} />}
    </>
  );
}
