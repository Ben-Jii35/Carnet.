// Rappels : notification du système quand une tâche datée arrive à son heure,
// ou quelques minutes avant un événement. Rien n'est envoyé hors de la machine.
import { onBackgroundTick } from "./backgroundTick";
import { withShortcut } from "./shortcutKeys";
import type { Occurrence, Task } from "../api/types";
import { dueLabel, hasTime, parseLocal, timeLabel, toDateStr } from "../components/agenda/dates";
import { NO_REMINDER } from "../components/agenda/eventReminder";
import { plural, t as tl } from "../i18n";
import { postpone, readLater, SNOOZES, takeLater, type Later } from "./snooze";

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

/**
 * Instant du rappel d'un événement, ou `null` s'il n'en a pas. Sans choix propre à l'événement, le réglage
 * général s'applique ; une journée entière prévient alors le matin, sauf si elle vient d'un abonnement
 * (jours fériés, vacances scolaires…).
 */
function eventReminderAt(o: Occurrence, start: Date, opts: ReminderOptions): number | null {
  if (o.reminder === NO_REMINDER) return null;
  if (o.reminder != null) return start.getTime() - o.reminder * 60_000;
  if (opts.eventsBefore <= 0) return null;
  if (!o.allDay) return start.getTime() - opts.eventsBefore * 60_000;
  if (!opts.dayTasksAt || o.readOnly) return null;
  const [h, m] = opts.dayTasksAt.split(":").map(Number);
  return new Date(start).setHours(h, m, 0, 0);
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
  for (const o of events) {
    const start = parseLocal(o.start);
    const at = eventReminderAt(o, start, opts);
    if (at === null || at <= since || at > now) continue;
    const where = o.location ? ` · ${o.location}` : "";
    const left = Math.ceil((start.getTime() - now) / 60_000);
    const when = dueLabel(o.start, new Date(now));
    // Une journée entière n'est manquée que le lendemain.
    const missed = o.allDay ? toDateStr(today) > o.start.slice(0, 10) : left <= 0 && now - at > LATE;
    const body = missed
      ? tl("Rappel manqué : prévu {0}", when)
      : o.allDay
        ? tl("Journée entière, {0}", when)
        : left > 60
          ? tl("Prévu {0}", when)
          : left > 0
            ? tl("À {0} (dans {1} min){2}", timeLabel(start), left, where)
            : tl("C'est maintenant");
    out.push({ key: `e:${o.eventId}:${o.start}`, title: o.title, body: left > 0 && left <= 60 && !missed && !o.allDay ? body : body + where });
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
/** Un rappel tombe au plus quatre semaines avant son événement. */
const AHEAD_DAYS = 29;

type Fallback = (text: string, action?: { label: string; run: () => void }) => void;

/** Boutons d'une notification : reporter. macOS et certains bureaux Linux ne les montrent pas. */
const ACTIONS = "carnet-rappel";

/** `later` : reporte le rappel. Absent, la notification n'a pas de bouton. */
async function notify(r: Reminder, fallback: Fallback, later?: (id: string) => void) {
  try {
    const n = await import("@tauri-apps/plugin-notification");
    let ok = await n.isPermissionGranted();
    if (!ok) ok = (await n.requestPermission()) === "granted";
    if (ok) return n.sendNotification({ title: r.title, body: r.body, ...(later && { actionTypeId: ACTIONS, extra: { ...r } }) });
  } catch {
    /* hors de Tauri ou notifications indisponibles : on affiche dans l'appli */
  }
  fallback(`⏰ ${r.title} · ${r.body}`, later && { label: SNOOZES[0].label, run: () => later(SNOOZES[0].id) });
}

/** Clic sur une notification ou sur l'un de ses boutons. Renvoie la fonction d'arrêt. */
function listenActions(run: (action: string, r: Reminder) => void): () => void {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return () => {};
  const listening = import("@tauri-apps/plugin-notification")
    .then(async (n) => {
      await n.registerActionTypes([{ id: ACTIONS, actions: SNOOZES.map(({ id, label }) => ({ id, title: label })) }]);
      return n.onAction((e) => {
        // Le type du module décrit la notification elle-même ; elle arrive avec l'action choisie.
        const { actionId, notification } = e as unknown as { actionId: string; notification?: { extra?: Partial<Reminder> } };
        const { key, title = "", body = "" } = notification?.extra ?? {};
        if (key) run(actionId, { key, title, body });
      });
    })
    .catch(() => null);
  return () => void listening.then((l) => l?.unregister());
}

/** Notification d'essai, depuis les paramètres (demande l'autorisation au besoin). */
export const testReminder = (fallback: Fallback) =>
  notify({ key: "test", title: tl("Carnet"), body: tl("Les rappels fonctionnent.") }, fallback);

/** Démarre la surveillance des rappels pour le coffre ouvert. Renvoie la fonction d'arrêt. */
export function startReminders(deps: {
  /** Clé où retenir le dernier passage : au retour, les rappels tombés entre-temps sont montrés. */
  memory: string;
  /** Tâches chargées : avant, un passage ne verrait rien et les rappels seraient perdus. */
  ready: Promise<unknown>;
  tasks: () => Task[];
  events: (from: string, to: string) => Promise<Occurrence[]>;
  /** Change à chaque modification de l'agenda. */
  eventsVersion?: () => number;
  options: () => ReminderOptions;
  toast: Fallback;
  /** Où garder les rappels reportés. */
  later?: string;
  /** Clic sur une notification : montrer ce qu'elle annonce. */
  open?: (r: Reminder) => void;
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
  let seen = 0;
  const sent = new Set<string>();
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const laterKey = deps.later;
  const readWaiting = () => (laterKey ? readLater(localStorage.getItem(laterKey)) : []);
  const writeWaiting = (list: Later[]) => laterKey && localStorage.setItem(laterKey, JSON.stringify(list));
  const snooze = (id: string, r: Reminder) => {
    const choice = SNOOZES.find((s) => s.id === id);
    if (choice) writeWaiting(postpone(readWaiting(), { key: r.key, title: r.title, body: r.body, at: choice.at(Date.now()) }));
  };
  const deaf = laterKey ? listenActions((action, r) => (action === "tap" ? deps.open?.(r) : snooze(action, r))) : () => {};

  const check = async () => {
    const now = Date.now();
    const opts = deps.options();
    // Un événement ajouté ou modifié est relu tout de suite : son rappel peut tomber dans la minute.
    const version = deps.eventsVersion?.() ?? 0;
    if (version !== seen || now - eventsAt > EVENTS_REFRESH) {
      const d = new Date(now);
      try {
        events = await deps.events(day(new Date(Math.min(since, now))), day(new Date(d.getFullYear(), d.getMonth(), d.getDate() + AHEAD_DAYS)));
        eventsAt = now;
        seen = version;
      } catch {
        /* agenda illisible : on réessaiera au prochain passage */
      }
    }
    if (stopped) return;
    const fresh = dueReminders(deps.tasks(), events, since, now, opts, deps.journalWritten?.() ?? true).filter((r) => !sent.has(r.key));
    for (const r of fresh) sent.add(r.key);
    const waiting = takeLater(readWaiting(), deps.tasks(), now);
    if (waiting.rest.length !== readWaiting().length) writeWaiting(waiting.rest);
    for (const r of [...waiting.due, ...summarize(fresh)]) void notify(r, deps.toast, laterKey ? (id) => snooze(id, r) : undefined);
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
    deaf();
  };
}
