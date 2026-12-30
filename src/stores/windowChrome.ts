import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * Intégration de la fenêtre : aucune barre de titre système. Sous Windows et
 * Linux, la fenêtre est sans décor (`decorations: false`) et Carnet dessine ses
 * boutons (voir `TitleBar`) ; sous macOS, les feux tricolores natifs se posent
 * au-dessus de la barre latérale.
 */
const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type Platform = "mac" | "windows" | "linux";

export function detectPlatform(ua = typeof navigator !== "undefined" ? navigator.userAgent : ""): Platform {
  if (/Mac|iPhone|iPad/i.test(ua)) return "mac";
  if (/Windows/i.test(ua)) return "windows";
  return "linux";
}

export function initWindowChrome() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.platform = detectPlatform();
  if (inTauri()) root.dataset.desktop = "";
}

/** Boutons de fenêtre dessinés par Carnet (partout sauf macOS). */
export const hasCustomTitleBar = () => inTauri() && detectPlatform() !== "mac";

const BG = { light: "#fbfaf7", dark: "#1d1e21" } as const;
let last = "";

/** `theme` : choix de l'utilisateur ; `dark` : rendu effectif. */
export function syncWindowTheme(theme: "light" | "dark" | "system", dark: boolean) {
  if (!inTauri()) return;
  const key = `${theme}:${dark}`;
  if (key === last) return;
  last = key;
  const w = getCurrentWindow();
  // « Système » : on rend la main à l'OS pour que le suivi automatique continue.
  w.setTheme(theme === "system" ? null : theme).catch(() => {});
  w.setBackgroundColor(dark ? BG.dark : BG.light).catch(() => {});
}

/** Ramène la fenêtre, qu'elle soit cachée, réduite ou derrière les autres. */
export async function showCarnet() {
  const w = getCurrentWindow();
  try {
    await w.show();
    await w.unminimize();
    await w.setFocus();
  } catch {
    /* fenêtre déjà au premier plan */
  }
}
