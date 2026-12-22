import type { AgendaEvent, Occurrence, Task } from "../../api/types";
import { addDays, parseLocal } from "../agenda/dates";

/** Un événement et la date à montrer : la prochaine occurrence pour une série. */
export interface DatedEvent {
  event: AgendaEvent;
  start: string;
}

const endOf = (e: AgendaEvent): Date => (e.end ? parseLocal(e.end) : e.allDay ? addDays(parseLocal(e.start), 1) : parseLocal(e.start));

/**
 * Sépare les événements à venir (du plus proche au plus lointain) et passés (du plus récent au plus ancien).
 * `occurrences` ne couvre que les calendriers visibles : une série d'un calendrier masqué
 * (absent de `visibleCalendars`) reste « à venir », faute de savoir si elle est finie.
 */
export function splitEvents(events: AgendaEvent[], occurrences: Occurrence[], visibleCalendars: Set<string>, now = new Date()) {
  const next = new Map<string, string>();
  for (const o of occurrences) {
    if (parseLocal(o.end) <= now) continue;
    const cur = next.get(o.eventId);
    if (!cur || o.start < cur) next.set(o.eventId, o.start);
  }
  const upcoming: DatedEvent[] = [];
  const past: DatedEvent[] = [];
  for (const event of events) {
    const start = (event.rrule && next.get(event.id)) || event.start;
    const live = event.rrule ? next.has(event.id) || !visibleCalendars.has(event.calendarId) : endOf(event) > now;
    (live ? upcoming : past).push({ event, start });
  }
  upcoming.sort((a, b) => a.start.localeCompare(b.start));
  past.sort((a, b) => b.start.localeCompare(a.start));
  return { upcoming, past };
}

/** Tâches à faire : échéance la plus proche d'abord, puis priorité, puis ordre de la liste. */
export function sortTodo(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || b.priority - a.priority || a.position - b.position);
}
