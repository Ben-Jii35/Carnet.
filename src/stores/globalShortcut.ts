import { currentBindings, shortcutLabel } from "./shortcutKeys";
import { toAccelerator } from "./shortcuts";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isRegistered, register, unregister } from "@tauri-apps/plugin-global-shortcut";
import { useApp } from "./app";
import { usePrefs } from "./prefs";
import { t } from "../i18n";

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

/** Raccourci enregistré auprès du système. */
let current: string | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function apply(): Promise<boolean> {
  const combo = usePrefs.getState().globalShortcut ? currentBindings().global : null;
  const wanted = combo && toAccelerator(combo);
  if (wanted === current) return true;
  try {
    if (current) {
      await unregister(current);
      current = null;
    }
    if (wanted) {
      if (await isRegistered(wanted)) await unregister(wanted);
      await register(wanted, (e) => {
        if (e.state === "Pressed") void summon();
      });
      current = wanted;
    }
    return true;
  } catch (e) {
    console.warn("raccourci global indisponible", e);
    return false;
  }
}

/** Raccourci système : fait apparaître Carnet et ouvre la palette. Suit les préférences ; renvoie false si le système l'a refusé. */
export function syncGlobalShortcut(): Promise<boolean> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return Promise.resolve(true);
  // L'un après l'autre : deux changements rapprochés ne doivent pas se croiser.
  const next = queue.then(apply);
  queue = next;
  return next;
}

/** À appeler au démarrage : suit la préférence pendant toute la session. */
export function startGlobalShortcut() {
  void syncGlobalShortcut();
  return usePrefs.subscribe((s, prev) => {
    if (s.globalShortcut === prev.globalShortcut && s.shortcuts === prev.shortcuts) return;
    void syncGlobalShortcut().then((ok) => {
      if (!ok) useApp.getState().toast(t("Impossible d'activer {0} : raccourci déjà pris par une autre application ?", shortcutLabel("global") ?? ""), "error");
    });
  });
}
