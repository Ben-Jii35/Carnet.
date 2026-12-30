// Agendas abonnés : relus toutes les heures tant que Carnet tourne, fenêtre affichée ou non.
// L'accueil et les rappels les suivent sans qu'il faille ouvrir le calendrier.
import { api } from "../api";
import type { Calendar } from "../api/types";
import { useAgenda } from "./agenda";
import { onBackgroundTick } from "./backgroundTick";

const EVERY = 60 * 60_000;
/** Adresse injoignable (ordinateur hors ligne, réveil…) : pas de nouvel essai avant ce délai. */
const RETRY = 5 * 60_000;

/** Dernier essai de chaque abonnement, réussi ou non. */
const tried = new Map<string, number>();

/** Abonnements à relire maintenant. */
export const staleCalendars = (calendars: Calendar[], now: number, last: ReadonlyMap<string, number> = tried): Calendar[] =>
  calendars.filter((c) => c.source === "subscription" && now - (c.refreshedAt ?? 0) > EVERY && now - (last.get(c.id) ?? 0) > RETRY);

let running: Promise<void> | null = null;

/** Relit les abonnements qui datent. Un échec ne dérange pas : les événements déjà connus restent. */
export function refreshSubscriptions(): Promise<void> {
  running ??= (async () => {
    const now = Date.now();
    const stale = staleCalendars(useAgenda.getState().calendars, now);
    if (!stale.length) return;
    stale.forEach((c) => tried.set(c.id, now));
    const done = await Promise.all(stale.map((c) => api.icsRefresh(c.id).catch(() => null)));
    if (!done.some(Boolean)) return;
    await useAgenda.getState().loadCalendars();
    useAgenda.getState().bumpEvents();
  })().finally(() => (running = null));
  return running;
}

/** Surveille les abonnements du coffre ouvert. Renvoie la fonction d'arrêt. */
export function startSubscriptions(): () => void {
  void useAgenda.getState().loadCalendars().then(refreshSubscriptions);
  return onBackgroundTick(() => void refreshSubscriptions());
}
