// Barres des événements de plusieurs jours, semaine par semaine.
import { addDays } from "./dates";

interface Span {
  start: Date;
  end: Date;
  allDay: boolean;
}

export interface Bar<T> {
  item: T;
  /** Ligne de la barre : deux barres qui se croisent n'ont jamais la même. */
  lane: number;
  /** Premier jour couvert dans la semaine (0 à 6) et nombre de jours. */
  from: number;
  span: number;
  /** Faux si l'événement a commencé avant, ou continue après, cette semaine. */
  starts: boolean;
  ends: boolean;
}

/** L'élément touche-t-il ce jour ? (fin exclusive) */
export const onDay = (it: Span, day: Date) => it.start < addDays(day, 1) && it.end > day;

/** Journées entières sur deux jours ou plus, ou au moins 24 h d'affilée. Une soirée qui passe minuit n'en est pas une. */
export const isLong = (it: Span) => it.end > addDays(it.start, 1) || (!it.allDay && it.end >= addDays(it.start, 1));

export function layoutBars<T extends Span>(items: T[], days: Date[]): Bar<T>[] {
  const long = items.filter(isLong).sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
  const lanes: number[] = []; // premier jour libre de chaque ligne
  const out: Bar<T>[] = [];
  for (const item of long) {
    const from = days.findIndex((d) => onDay(item, d));
    if (from < 0) continue;
    const span = days.filter((d) => onDay(item, d)).length;
    let lane = lanes.findIndex((free) => free <= from);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = from + span;
    out.push({ item, lane, from, span, starts: item.start >= days[0], ends: item.end <= addDays(days[days.length - 1], 1) });
  }
  return out;
}

/** Lignes prises par les barres au-dessus des éléments d'un jour. */
export const lanesOn = (bars: Bar<unknown>[], day: number) => bars.reduce((n, b) => (b.from <= day && day < b.from + b.span ? Math.max(n, b.lane + 1) : n), 0);
