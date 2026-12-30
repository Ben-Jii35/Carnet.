// Vue Chronologie : place de chaque fiche sur l'axe du temps. Les jours sont comptés en entiers,
// à midi, pour ne jamais buter sur un changement d'heure.
import type { ViewConfig } from "../../api/types";

export type Scale = NonNullable<ViewConfig["scale"]>;

/** Largeur d'un jour, en pixels. */
export const DAY_PX: Record<Scale, number> = { day: 36, week: 14, month: 4 };
/** Jours vides gardés de chaque côté. */
const MARGIN: Record<Scale, number> = { day: 7, week: 21, month: 62 };
/** Au-delà, une date saisie de travers étirerait l'axe à l'infini. */
const MAX_DAYS = 366 * 12;

const DAY = 86_400_000;
export const toDay = (iso: string): number => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);
export const fromDay = (n: number): string => new Date(n * DAY).toISOString().slice(0, 10);
const ISO = /^\d{4}-\d{2}-\d{2}/;

export interface Span {
  start: number;
  /** Dernier jour, compris. */
  end: number;
}

/** Durée d'une fiche. Sans fin, ou avec une fin avant le début, elle tient sur un jour. */
export function spanOf(start: unknown, end: unknown): Span | null {
  const a = typeof start === "string" && ISO.test(start) ? toDay(start) : null;
  const b = typeof end === "string" && ISO.test(end) ? toDay(end) : null;
  const first = a ?? b;
  if (first === null || Number.isNaN(first)) return null;
  return { start: first, end: b !== null && b > first ? b : first };
}

/** Premier et dernier jour affichés : toutes les fiches et aujourd'hui, avec de l'air. */
export function axis(spans: Span[], today: number, scale: Scale): Span {
  const near = spans.filter((s) => Math.abs(s.start - today) < MAX_DAYS && Math.abs(s.end - today) < MAX_DAYS);
  const start = Math.min(today, ...near.map((s) => s.start)) - MARGIN[scale];
  const end = Math.max(today, ...near.map((s) => s.end)) + MARGIN[scale];
  return { start, end };
}

/** Fiche déplacée ou étirée de `by` jours, sans jamais finir avant de commencer. */
export function drag(span: Span, part: "move" | "start" | "end", by: number): Span {
  if (part === "move") return { start: span.start + by, end: span.end + by };
  if (part === "start") return { start: Math.min(span.start + by, span.end), end: span.end };
  return { start: span.start, end: Math.max(span.end + by, span.start) };
}

export interface Tick {
  day: number;
  /** Nombre de jours couverts. */
  span: number;
  date: Date;
}

/** Graduations du haut (mois, ou années à l'échelle des mois) et du bas (jours, semaines ou mois). */
export function ticks({ start, end }: Span, scale: Scale): { top: Tick[]; bottom: Tick[] } {
  const cut = (same: (a: Date, b: Date) => boolean): Tick[] => {
    const out: Tick[] = [];
    for (let day = start; day <= end; day++) {
      const date = new Date(day * DAY);
      const last = out[out.length - 1];
      if (last && same(last.date, date)) last.span++;
      else out.push({ day, span: 1, date });
    }
    return out;
  };
  const month = (a: Date, b: Date) => a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear();
  if (scale === "month") return { top: cut((a, b) => a.getUTCFullYear() === b.getUTCFullYear()), bottom: cut(month) };
  return { top: cut(month), bottom: scale === "day" ? cut(() => false) : cut((_, b) => b.getUTCDay() !== 1) };
}
