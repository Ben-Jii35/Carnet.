// Rappels : notification du système quand une tâche datée arrive à son heure,
// ou quelques minutes avant un événement. Rien n'est envoyé hors de la machine.
import { onBackgroundTick } from "./backgroundTick";
import { withShortcut } from "./shortcutKeys";
import type { Occurrence, Task } from "../api/types";
import { dueLabel, hasTime, parseLocal, timeLabel, toDateStr } from "../components/agenda/dates";
import { plural, t as tl } from "../i18n";

export interface Reminder {
  key: string;
  title: string;
  body: string;
}

export interface ReminderOptions {
  tasks: boolean;
  eventsBefore: number;
  /** Heure (« 09:00 ») où annoncer les tâches du jour sans heure ; vide : jamais. */
  dayTasksAt?: string;
  journalAt?: string;
}

/** Instant d'aujourd'hui à cette heure, s'il tombe dans ]since, now]. */
function passedToday(hour: string, since: number, now: number): boolean {
  const [h, m] = hour.split(":").map(Number);
  const at = new Date(now).setHours(h, m, 0, 0);
  return at > since && at <= now;
}

/** Au-delà de ce retard, le rappel dit quand c'était prévu au lieu de faire comme si c'était maintenant. */
const LATE = 5 * 60_000;
/** Carnet fermé plus longtemps : les rappels plus anciens ne sont pas repris. */
const CATCH_UP = 7 * 24 * 3600_000;
/** Plus de rappels manqués que ça : une seule notification les résume. */
const MAX_SEPARATE = 3;

/**
 * Rappels dont l'heure tombe dans ]since, now]. `since` est l'instant du passage précédent :
 * chaque rappel ne sort qu'une fois, même si la vérification tourne toutes les 30 s.
 */
export function dueReminders(
  tasks: Task[],
  events: Occurrence[],
  since: number,
  now: number,
  opts: ReminderOptions,
  journalWritten = true,
): Reminder[] {
  const out: Reminder[] = [];
  const today = new Date(now);
  if (opts.journalAt && !journalWritten && passedToday(opts.journalAt, since, now)) {
    out.push({ key: `j:${today.toDateString()}`, title: tl("Note du jour"), body: withShortcut(tl("Un moment pour écrire ta note du jour ?"), "journal") });
  }
  if (opts.dayTasksAt && passedToday(opts.dayTasksAt, since, now)) {
    const day = toDateStr(today);
    const list = tasks.filter((t) => !t.done && t.due === day);
    if (list.length === 1) out.push({ key: `d:${day}`, title: list[0].title, body: tl("À faire aujourd'hui") });
    else if (list.length) out.push({ key: `d:${day}`, title: plural(list.length, "{0} tâche pour aujourd'hui", "{0} tâches pour aujourd'hui"), body: names(list) });
  }
  if (opts.tasks) {
    for (const t of tasks) {
      if (t.done || !t.due || !hasTime(t.due)) continue;
      const at = parseLocal(t.due).getTime();
      if (at > since && at <= now) out.push({ key: `t:${t.id}:${t.due}`, title: t.title, body: now - at > LATE ? tl("Rappel manqué : prévu {0}", dueLabel(t.due, new Date(now))) : tl("Tâche prévue à {0}", timeLabel(parseLocal(t.due))) });
    }
  }
  if (opts.eventsBefore > 0) {
    for (const o of events) {
      if (o.allDay) continue;
      const start = parseLocal(o.start);
      const at = start.getTime() - opts.eventsBefore * 60_000;
      if (at > since && at <= now) {
        const where = o.location ? ` · ${o.location}` : "";
        const left = Math.ceil((start.getTime() - now) / 60_000);
        const body = left > 0 ? tl("À {0} (dans {1} min){2}", timeLabel(start), left, where) : tl("Rappel manqué : prévu {0}", dueLabel(o.start, new Date(now))) + where;
        out.push({ key: `e:${o.eventId}:${o.start}`, title: o.title, body });
      }
    }
  }
  return out;
}

/** Les premiers titres, puis « et N autres ». */
function names(list: { title: string }[]): string {
  const more = list.length - MAX_SEPARATE;
  const first = list.slice(0, MAX_SEPARATE).map((r) => r.title).join(", ");
  return more > 0 ? `${first} ${plural(more, "et {0} autre", "et {0} autres")}` : first;
}

/** Au retour, une longue liste devient une seule notification. */
export function summarize(list: Reminder[]): Reminder[] {
  if (list.length <= MAX_SEPARATE) return list;
  return [{ key: list.map((r) => r.key).join("|"), title: tl("{0} rappels pendant ton absence", list.length), body: names(list) }];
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
  /** Clé où retenir le dernier passage : au retour, les rappels tombés entre-temps sont montrés. */
  memory: string;
  /** Tâches chargées : avant, un passage ne verrait rien et les rappels seraient perdus. */
  ready: Promise<unknown>;
  tasks: () => Task[];
  events: (from: string, to: string) => Promise<Occurrence[]>;
  options: () => ReminderOptions;
  toast: (text: string) => void;
  /** Vrai si la note du jour existe déjà. */
  journalWritten?: () => boolean;
}): () => void {
  const started = Date.now();
  const last = Number(localStorage.getItem(deps.memory)) || started;
  let since = Math.min(started, Math.max(last, started - CATCH_UP));
  let stopped = false;
  let busy = false;
  let events: Occurrence[] = [];
  let eventsAt = 0;
  const sent = new Set<string>();
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const check = async () => {
    const now = Date.now();
    const opts = deps.options();
    if (opts.eventsBefore > 0 && now - eventsAt > EVENTS_REFRESH) {
      const d = new Date(now);
      try {
        events = await deps.events(day(new Date(Math.min(since, now))), day(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2)));
        eventsAt = now;
      } catch {
        /* agenda illisible : on réessaiera au prochain passage */
      }
    }
    if (stopped) return;
    const fresh = dueReminders(deps.tasks(), events, since, now, opts, deps.journalWritten?.() ?? true).filter((r) => !sent.has(r.key));
    for (const r of fresh) sent.add(r.key);
    for (const r of summarize(fresh)) void notify(r, deps.toast);
    since = now;
    localStorage.setItem(deps.memory, String(now));
  };
  const tick = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      await deps.ready;
      await check();
    } finally {
      busy = false;
    }
  };
  void tick();
  const id = setInterval(() => void tick(), TICK);
  // Fenêtre cachée, le système ralentit les minuteurs : le cœur prend le relais.
  const un = onBackgroundTick(() => void tick());
  return () => {
    stopped = true;
    clearInterval(id);
    un();
  };
}
