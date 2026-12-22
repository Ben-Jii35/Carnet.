// Fermer la fenêtre sans quitter Carnet : rappels, sauvegardes et IA continuent, une icône
// près de l'horloge rouvre la fenêtre. Le réglage `keepRunning` revient à une vraie fermeture.
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { api } from "../api";
import { askToAbandon } from "../components/common/SaveAlert";
import { flushAll, saveState } from "../components/editor/autosave";
import { t } from "../i18n";
import { useApp } from "./app";
import { usePrefs } from "./prefs";

const inTauri = () => "__TAURI_INTERNALS__" in window;

/** Enregistre ce qui est en attente. Jamais bloquant : 2 s au plus. Faux si tout n'a pas pu l'être. */
function save(): Promise<boolean> {
  return Promise.race([
    flushAll().then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((r) => setTimeout(() => r(false), 2000)),
  ]);
}

/** Quitte vraiment Carnet (la sauvegarde « à la fermeture » est faite par le cœur). */
export async function quitApp() {
  await save();
  if (saveState() === "failed") {
    // La fenêtre peut être cachée : on la montre pour poser la question.
    const w = getCurrentWindow();
    await Promise.all([w.show(), w.unminimize(), w.setFocus()]).catch(() => {});
    return askToAbandon(() => void quitApp());
  }
  await api.appQuit().catch(useApp.getState().fail);
}

const HINT = "carnet.backgroundHint";

/** La première fois, dit où Carnet est passé. */
async function explainOnce() {
  try {
    if (localStorage.getItem(HINT)) return;
    localStorage.setItem(HINT, "1");
    const n = await import("@tauri-apps/plugin-notification");
    if (!((await n.isPermissionGranted()) || (await n.requestPermission()) === "granted")) return;
    n.sendNotification({
      title: t("Carnet reste actif"),
      body: t("Pour le rouvrir : son icône près de l'horloge, ou relance Carnet. Pour quitter : clic droit sur l'icône."),
    });
  } catch {
    /* notifications indisponibles */
  }
}

/** Cache la fenêtre. Renvoie faux si le cœur a refusé : il faut alors la fermer pour de bon. */
async function hide(saved: boolean): Promise<boolean> {
  try {
    await api.windowHide();
  } catch {
    return false;
  }
  // Comme quand Carnet quittait : les pages verrouillées ne restent pas ouvertes sans fenêtre.
  // Sauf si leur texte n'a pas pu être enregistré : le verrouillage le perdrait.
  if (saved && useApp.getState().unlocked.size) void useApp.getState().relockAll().catch(() => {});
  void explainOnce();
  return true;
}

/** Fermeture de la fenêtre, icône et demande de quitter. Renvoie la fonction d'arrêt. */
export function startBackground(): () => void {
  const wanted = () => usePrefs.getState().keepRunning && !!useApp.getState().vault;
  let shown = false;
  const syncTray = () => {
    if (!inTauri() || wanted() === shown) return;
    shown = wanted();
    // Sans icône (bureau qui n'en affiche pas), relancer Carnet rouvre la fenêtre.
    api.traySet(shown ? { open: t("Ouvrir Carnet"), quit: t("Quitter Carnet") } : null).catch((e) => console.warn(e));
  };
  syncTray();
  const unsubs = [usePrefs.subscribe(syncTray), useApp.subscribe((s, prev) => s.vault !== prev.vault && syncTray())];

  const close = getCurrentWindow().onCloseRequested(async (event) => {
    const saved = await save();
    if (saveState() === "failed") {
      event.preventDefault();
      return askToAbandon(() => void getCurrentWindow().close());
    }
    // Sans `preventDefault`, Tauri détruit la fenêtre et Carnet quitte.
    if (wanted() && (await hide(saved))) event.preventDefault();
  });
  const quit = inTauri() ? import("@tauri-apps/api/event").then(({ listen }) => listen("quit-requested", () => void quitApp())) : null;
  return () => {
    unsubs.forEach((f) => f());
    void close.then((f) => f());
    void quit?.then((f) => f());
  };
}

/** Jour affiché. Carnet peut rester ouvert des jours : à son retour, la fenêtre passe au jour même. */
export function useToday(): string {
  const [day, setDay] = useState(() => new Date().toDateString());
  useEffect(() => {
    const sync = () => setDay(new Date().toDateString());
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);
  return day;
}
