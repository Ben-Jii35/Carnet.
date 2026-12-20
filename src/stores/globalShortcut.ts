import { getCurrentWindow } from "@tauri-apps/api/window";
import { isRegistered, register, unregister } from "@tauri-apps/plugin-global-shortcut";
import { useApp } from "./app";
import { usePrefs } from "./prefs";
import { t } from "../i18n";

/** Raccourci système : fait apparaître Carnet et ouvre la palette, prête à créer une note ou une tâche. */
export const GLOBAL_SHORTCUT = "CommandOrControl+Alt+N";
export const GLOBAL_SHORTCUT_LABEL = "Ctrl Alt N";

async function summon() {
  const w = getCurrentWindow();
  try {
    await w.unminimize();
    await w.show();
    await w.setFocus();
  } catch {
    /* fenêtre déjà au premier plan */
  }
  if (useApp.getState().vault) useApp.getState().setSearchOpen(true);
}

let current = false;

/** Enregistre ou retire le raccourci selon la préférence. Renvoie false si le système l'a refusé. */
export async function syncGlobalShortcut(on = usePrefs.getState().globalShortcut): Promise<boolean> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return true;
  try {
    if (on && !current) {
      if (await isRegistered(GLOBAL_SHORTCUT)) await unregister(GLOBAL_SHORTCUT);
      await register(GLOBAL_SHORTCUT, (e) => {
        if (e.state === "Pressed") void summon();
      });
      current = true;
    } else if (!on && current) {
      await unregister(GLOBAL_SHORTCUT);
      current = false;
    }
    return true;
  } catch (e) {
    console.warn("raccourci global indisponible", e);
    return false;
  }
}

/** À appeler au démarrage : suit la préférence pendant toute la session. */
export function startGlobalShortcut() {
  void syncGlobalShortcut();
  return usePrefs.subscribe((s, prev) => {
    if (s.globalShortcut !== prev.globalShortcut)
      void syncGlobalShortcut(s.globalShortcut).then((ok) => {
        if (!ok) useApp.getState().toast(t("Impossible d'activer Ctrl Alt N : raccourci déjà pris par une autre application ?"), "error");
      });
  });
}
