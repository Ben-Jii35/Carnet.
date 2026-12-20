// Synchro automatique, pilotée par l'interface : on enregistre d'abord ce qui est en
// cours d'écriture, puis on synchronise, puis on recharge ce qui a changé.
import { create } from "zustand";
import { flushAll } from "../../components/editor/autosave";
import { useApp } from "../../stores/app";
import { useAgenda } from "../../stores/agenda";
import { useExperimental } from "../flags";
import { syncApi, type SyncReport } from "./api";

interface SyncRun {
  busy: boolean;
  last: SyncReport | null;
  error: string | null;
  /** Change quand la page ouverte a été modifiée par la synchro (pour la recharger). */
  nonce: number;
}

export const useSyncRun = create<SyncRun>(() => ({ busy: false, last: null, error: null, nonce: 0 }));

let lastAttempt = 0;

export async function syncNow(manual = false): Promise<SyncReport | null> {
  if (useSyncRun.getState().busy) return null;
  useSyncRun.setState({ busy: true });
  lastAttempt = Date.now();
  try {
    await flushAll();
    const r = await syncApi.now();
    useSyncRun.setState({ last: r, error: null });
    if (r.received > 0) {
      const app = useApp.getState();
      await app.refreshPages();
      void useAgenda.getState().loadTasks();
      const v = app.view;
      if (v.kind === "page" && r.pages.includes(v.id)) useSyncRun.setState((s) => ({ nonce: s.nonce + 1 }));
    }
    if (r.conflicts > 0) {
      useApp.getState().toast(`Synchro : ${r.conflicts} conflit(s), l'autre version est dans l'historique de la page`);
    } else if (manual) {
      useApp.getState().toast(r.received || r.sent ? `Synchro faite : ${r.sent} envoyé(s), ${r.received} reçu(s)` : "Déjà à jour");
    }
    return r;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    useSyncRun.setState({ error: msg });
    if (manual) useApp.getState().fail(e);
    return null;
  } finally {
    useSyncRun.setState({ busy: false });
  }
}

/** Démarre la synchro automatique tant qu'un coffre est ouvert. Renvoie la fonction d'arrêt. */
export function startSync(): () => void {
  let interval = 0;
  let stopped = false;
  const tick = async (force = false) => {
    if (stopped || !useExperimental.getState().sync || !useApp.getState().vault) return;
    try {
      const s = await syncApi.status();
      interval = s.enabled ? s.intervalMinutes : 0;
      if (!s.enabled || (!force && (interval === 0 || Date.now() - lastAttempt < interval * 60_000))) return;
      await syncNow();
    } catch {
      /* pas de coffre ou synchro non configurée */
    }
  };
  // Au démarrage, puis chaque minute, et au retour sur l'application (utile sur mobile).
  const first = setTimeout(() => void tick(true), 3000);
  const timer = setInterval(() => void tick(), 60_000);
  const onVisible = () => {
    if (document.visibilityState === "visible" && interval > 0 && Date.now() - lastAttempt > 30_000) void tick(true);
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    stopped = true;
    clearTimeout(first);
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
