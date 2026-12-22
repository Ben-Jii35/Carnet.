// Nouvelle version : le cœur lit la dernière release sur GitHub, au lancement puis une fois par jour.
// Rien n'est envoyé ni installé tout seul, et la vérification se coupe dans Paramètres → À propos.
import { create } from "zustand";
import { api } from "../api";
import { onBackgroundTick } from "./backgroundTick";
import { usePrefs } from "./prefs";

export const RELEASES_URL = "https://github.com/Ben-Jii35/Carnet./releases/latest";
const DAY = 24 * 60 * 60_000;
const DISMISSED = "carnet.updateDismissed";

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* stockage indisponible : gardé pour la session */
  }
};

interface UpdatesStore {
  /** Version plus récente que celle installée. */
  latest: string | null;
  /** Version dont l'annonce a été masquée. */
  dismissed: string | null;
  check: () => Promise<string | null>;
  dismiss: () => void;
}

export const useUpdates = create<UpdatesStore>((set, get) => ({
  latest: null,
  dismissed: read(DISMISSED),
  check: async () => {
    const latest = await api.updateCheck();
    set({ latest });
    return latest;
  },
  dismiss: () => {
    const { latest } = get();
    if (latest) write(DISMISSED, latest);
    set({ dismissed: latest });
  },
}));

/** Vrai si la dernière tentative date de plus d'un jour (ou si l'horloge a reculé). */
export const checkDue = (last: number, now: number) => !(last > now - DAY && last <= now);

/** Vérifie au lancement puis chaque jour, tant que le réglage est actif. */
export function startUpdates(): () => void {
  // Au lancement, toujours : le résultat précédent n'est pas gardé d'une session à l'autre.
  let last = 0;
  const run = () => {
    const now = Date.now();
    if (!usePrefs.getState().checkUpdates || !checkDue(last, now)) return;
    last = now;
    // Hors ligne : on réessaiera demain ou au prochain lancement, sans déranger.
    void useUpdates.getState().check().catch(() => {});
  };
  const timer = setTimeout(run, 5000);
  const un = onBackgroundTick(run);
  return () => {
    clearTimeout(timer);
    un();
  };
}
