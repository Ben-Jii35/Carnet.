import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * Intégration de la fenêtre au système : la barre de titre native suit le thème
 * de Carnet (Windows, GTK sous Linux, macOS) et, sous macOS, la barre est fondue
 * dans l'interface (feux tricolores au-dessus de la barre latérale).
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
