// Rappels : notification du système quand une tâche datée arrive à son heure,
// ou quelques minutes avant un événement. Rien n'est envoyé hors de la machine.
import { onBackgroundTick } from "./backgroundTick";
import { withShortcut } from "./shortcutKeys";
import type { Occurrence, Task } from "../api/types";
import { hasTime, parseLocal, timeLabel } from "../components/agenda/dates";
import { t as tl } from "../i18n";

export interface Reminder {
  key: string;
  title: string;
  body: string;
}

/**
 * Rappels dont l'heure tombe dans ]since, now]. `since` est l'instant du passage précédent :
 * chaque rappel ne sort qu'une fois, même si la vérification tourne toutes les 30 s.
 */
export function dueReminders(
  tasks: Task[],
  events: Occurrence[],
  since: number,
  now: number,
  opts: { tasks: boolean; eventsBefore: number; journalAt?: string },
  journalWritten = true,
): Reminder[] {
  const out: Reminder[] = [];
  if (opts.journalAt && !journalWritten) {
    const [h, m] = opts.journalAt.split(":").map(Number);
    const d = new Date(now);
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
    if (at > since && at <= now) out.push({ key: `j:${d.toDateString()}`, title: tl("Note du jour"), body: withShortcut(tl("Un moment pour écrire ta note du jour ?"), "journal") });
  }
  if (opts.tasks) {
    for (const t of tasks) {
      if (t.done || !t.due || !hasTime(t.due)) continue;
      const at = parseLocal(t.due).getTime();
      if (at > since && at <= now) out.push({ key: `t:${t.id}:${t.due}`, title: t.title, body: tl("Tâche prévue à {0}", timeLabel(parseLocal(t.due))) });
    }
  }
  if (opts.eventsBefore > 0) {
    for (const o of events) {
      if (o.allDay) continue;
      const start = parseLocal(o.start);
      const at = start.getTime() - opts.eventsBefore * 60_000;
      if (at > since && at <= now) {
        const where = o.location ? ` · ${o.location}` : "";
        out.push({ key: `e:${o.eventId}:${o.start}`, title: o.title, body: tl("À {0} (dans {1} min){2}", timeLabel(start), opts.eventsBefore, where) });
      }
    }
  }
  return out;
}

const TICK = 30_000;
const EVENTS_REFRESH = 5 * 60_000;

async function notify(r: Reminder, fallback: (text: string) => void) {
  try {
    const n = await import("@tauri-apps/plugin-notification");
    let ok = await n.isPermissionGranted();
    if (!ok) ok = (await n.requestPermission()) === "granted";
    if (ok) return n.sendNotification({ title: r.title, body: r.body });
  } catch {
    /* hors de Tauri ou notifications indisponibles : on affiche dans l'appli */
  }
  fallback(`⏰ ${r.title} · ${r.body}`);
}

/** Notification d'essai, depuis les paramètres (demande l'autorisation au besoin). */
export const testReminder = (fallback: (text: string) => void) =>
  notify({ key: "test", title: tl("Carnet"), body: tl("Les rappels fonctionnent.") }, fallback);

/** Démarre la surveillance des rappels pour le coffre ouvert. Renvoie la fonction d'arrêt. */
export function startReminders(deps: {
  tasks: () => Task[];
  events: (from: string, to: string) => Promise<Occurrence[]>;
  options: () => { tasks: boolean; eventsBefore: number; journalAt?: string };
  toast: (text: string) => void;
  /** Vrai si la note du jour existe déjà. */
  journalWritten?: () => boolean;
}): () => void {
  let since = Date.now();
  let events: Occurrence[] = [];
  let eventsAt = 0;
  const sent = new Set<string>();
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const tick = async () => {
    const now = Date.now();
    const opts = deps.options();
    if (opts.eventsBefore > 0 && now - eventsAt > EVENTS_REFRESH) {
      const d = new Date(now);
      try {
        events = await deps.events(day(d), day(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2)));
        eventsAt = now;
      } catch {
        /* agenda illisible : on réessaiera au prochain passage */
      }
    }
    for (const r of dueReminders(deps.tasks(), events, since, now, opts, deps.journalWritten?.() ?? true)) {
      if (sent.has(r.key)) continue;
      sent.add(r.key);
      void notify(r, deps.toast);
    }
    since = now;
  };
  const id = setInterval(() => void tick(), TICK);
  // Fenêtre cachée, le système ralentit les minuteurs : le cœur prend le relais.
  const un = onBackgroundTick(() => void tick());
  return () => {
    clearInterval(id);
    un();
  };
}
