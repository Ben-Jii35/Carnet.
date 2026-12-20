import type { Occurrence, Task } from "../../api/types";
import { addDays, dayLabel, parseLocal, sameDay, startOfDay, taskGroup } from "../agenda/dates";
import { lang, locale, t as tl, type Lang } from "../../i18n";

/** « il y a 5 min », « hier », « 12 déc. »… */
export function relativeTime(ms: number, now = Date.now()): string {
  const s = Math.round((now - ms) / 1000);
  if (s < 60) return tl("à l'instant");
  const m = Math.round(s / 60);
  if (m < 60) return tl("il y a {0} min", m);
  const h = Math.round(m / 60);
  const d0 = startOfDay(new Date(now)).getTime();
  if (ms >= d0) return tl("il y a {0} h", h);
  if (ms >= d0 - 86_400_000) return tl("hier");
  const d = new Date(ms);
  return d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: d.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" });
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  return h >= 5 && h < 18 ? tl("Bonjour") : tl("Bonsoir");
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Titre de la note du jour : « Samedi 19 décembre 2026 » (« Saturday 19 December 2026 » en anglais). */
export function journalTitle(d = new Date(), l: Lang = lang()): string {
  return capitalize(`${dayLabel(d, l)} ${d.getFullYear()}`);
}

/** Les titres possibles d'une note du jour : celui de la langue choisie, puis l'autre (coffre écrit dans l'autre langue). */
export function journalTitles(d = new Date()): string[] {
  const l = lang();
  return [journalTitle(d, l), journalTitle(d, l === "fr" ? "en" : "fr")];
}

/** La note du jour d'une date parmi `pages` (titre dans l'une ou l'autre langue). */
export function findJournal<P extends { title: string; trashedAt: number | null; kind: string }>(pages: P[], d = new Date()): P | undefined {
  const [a, b] = journalTitles(d);
  const live = (p: P) => p.trashedAt === null && p.kind === "document";
  return pages.find((p) => live(p) && p.title === a) ?? pages.find((p) => live(p) && p.title === b);
}

/** Date d'une note du jour d'après son titre (cherchée sur deux ans autour d'aujourd'hui). */
const dateCache = new Map<string, Date | null>();
export function journalDateOf(title: string, now = new Date()): Date | null {
  const key = `${now.toDateString()}|${title}`;
  if (dateCache.has(key)) return dateCache.get(key)!;
  const d = findJournalDate(title, now);
  if (dateCache.size > 200) dateCache.clear();
  dateCache.set(key, d);
  return d;
}

function findJournalDate(title: string, now: Date): Date | null {
  for (let i = 0; i <= 730; i++) {
    for (const sign of i === 0 ? [1] : [-1, 1]) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + sign * i);
      if (journalTitles(d).includes(title)) return d;
    }
  }
  return null;
}

/** Jours « souvenirs » à proposer à côté de la note du jour (une semaine, un mois, un an avant). */
export function lookbackDays(now = new Date()): { label: string; date: Date }[] {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const out = [
    { label: tl("Il y a une semaine"), date: new Date(y, m, d - 7) },
    { label: tl("Il y a un mois"), date: new Date(y, m - 1, d) },
    { label: tl("Il y a un an"), date: new Date(y - 1, m, d) },
  ];
  // 31 mars → « il y a un mois » n'existe pas : on l'omet plutôt que de tomber le 3 mars.
  return out.filter((x, i) => i === 0 || x.date.getDate() === d);
}

/** Jours d'affilée avec une note du jour, jusqu'à aujourd'hui (ou hier si aujourd'hui est encore vide). */
export function journalStreak(has: (title: string) => boolean, now = new Date()): number {
  const day = (n: number) => journalTitles(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  const hasDay = (n: number) => day(n).some(has);
  let i = hasDay(0) ? 0 : 1;
  let n = 0;
  while (n < 3650 && hasDay(i)) {
    n++;
    i++;
  }
  return n;
}

export interface AgendaDay {
  date: Date;
  label: string;
  events: Occurrence[];
  tasks: Task[];
}

/**
 * Regroupe tâches non faites et événements par jour sur `days` jours à partir d'aujourd'hui.
 * Les tâches en retard sont rendues à part ; les jours vides sont omis (sauf aujourd'hui).
 */
export function agendaDays(
  tasks: Task[],
  events: Occurrence[],
  now = new Date(),
  days = 7,
  from: Date = now,
): { overdue: Task[]; days: AgendaDay[] } {
  const t0 = startOfDay(from);
  const isToday = sameDay(t0, now);
  const open = tasks.filter((t) => !t.done && t.due);
  // Le retard n'a de sens que si la plage commence aujourd'hui.
  const overdue = isToday
    ? open.filter((t) => taskGroup(t.due, now) === "overdue").sort((a, b) => a.due!.localeCompare(b.due!) || b.priority - a.priority)
    : [];
  const out: AgendaDay[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(t0, i);
    const next = addDays(t0, i + 1);
    const ev = events
      .filter((o) => parseLocal(o.start) < next && (parseLocal(o.end) > day || (o.allDay && parseLocal(o.start) >= day)))
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
    const tk = open
      .filter((t) => sameDay(parseLocal(t.due!), day) && !overdue.includes(t))
      .sort((a, b) => a.due!.localeCompare(b.due!) || b.priority - a.priority);
    if (i === 0 || ev.length || tk.length) {
      const diff = Math.round((day.getTime() - startOfDay(now).getTime()) / 86_400_000);
      const label = diff === 0 ? tl("Aujourd'hui") : diff === 1 ? tl("Demain") : diff === -1 ? tl("Hier") : capitalize(dayLabel(day));
      out.push({ date: day, label, events: ev, tasks: tk });
    }
  }
  return { overdue, days: out };
}

interface PMNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
}

const nodeText = (n: PMNode): string =>
  n.type === "text" ? (n.text ?? "") : n.type === "pageLink" ? String(n.attrs?.label ?? "") : (n.content ?? []).map(nodeText).join("");

/** Dernières lignes lisibles d'un document (aperçu de la note du jour sur l'accueil). */
export function previewLines(doc: unknown, max = 6): { text: string; kind: "h" | "p" | "todo" | "done" }[] {
  const out: { text: string; kind: "h" | "p" | "todo" | "done" }[] = [];
  const walk = (n: PMNode) => {
    if (n.type === "heading") out.push({ text: nodeText(n), kind: "h" });
    else if (n.type === "paragraph") out.push({ text: nodeText(n), kind: "p" });
    else if (n.type === "taskItem") {
      const [first, ...rest] = n.content ?? [];
      out.push({ text: first ? nodeText(first) : "", kind: n.attrs?.checked ? "done" : "todo" });
      rest.forEach(walk);
    } else (n.content ?? []).forEach(walk);
  };
  walk((doc ?? {}) as PMNode);
  return out.filter((l) => l.text.trim()).slice(-max);
}
