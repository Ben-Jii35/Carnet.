import { withShortcut } from "../../stores/shortcutKeys";
import { open } from "@tauri-apps/plugin-dialog";
import { useState } from "react";
import { api } from "../../api";
import { flushAll } from "../editor/autosave";
import { useApp } from "../../stores/app";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon } from "../common/Icon";
import { t } from "../../i18n";

/** Nom du coffre courant + bascule vers un autre coffre. */
export function VaultSwitcher() {
  const { vault, config, setVault, changeVault, fail, sidebarPinned, narrow, toggleSidebar } = useApp();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  if (!vault) return null;

  const switchTo = (path: string) =>
    // Les dernières frappes d'abord : après, elles viseraient l'autre coffre.
    flushAll()
      .then(() => api.vaultOpen(path))
      .then(setVault)
      .catch(fail);

  const items: MenuItem[] = [
    ...config.vaults
      .filter((v) => v.path !== vault.path)
      .map((v) => ({ icon: "archive" as const, label: v.name, onClick: () => switchTo(v.path) })),
    {
      icon: "folder",
      label: t("Ouvrir un autre coffre…"),
      onClick: async () => {
        const dir = await open({ directory: true, title: t("Ouvrir un coffre Carnet") });
        if (typeof dir === "string") switchTo(dir);
      },
    },
    { icon: "plus", label: t("Créer un nouveau coffre…"), onClick: () => changeVault("create") },
    { icon: "settings", label: t("Gérer les coffres…"), onClick: () => changeVault() },
  ];

  return (
    <div className="vault-row">
      <button
        className="vault-switcher"
        title={vault.path}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({ x: r.left + 8, y: r.bottom + 4 });
        }}
      >
        <span className="vault-name">{vault.name}</span>
        <Icon name="chevronDown" size={14} className="muted" />
      </button>
      <button
        className="pin-btn"
        title={withShortcut(sidebarPinned || narrow ? t("Replier la barre latérale") : t("Épingler la barre latérale"), "sidebar")}
        onClick={toggleSidebar}
      >
        <Icon name="panelLeft" size={16} />
      </button>
      {menu && <ContextMenu {...menu} items={items} onClose={() => setMenu(null)} />}
    </div>
  );
}
