import { lang, t, type Lang } from "../../i18n";
// Dates locales « flottantes » partagées avec le cœur Rust :
// "AAAA-MM-JJ" (journée entière) ou "AAAA-MM-JJTHH:MM:SS".

const pad = (n: number) => String(n).padStart(2, "0");

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toDateTimeStr(d: Date): string {
  return `${toDateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

export function parseLocal(s: string): Date {
  const [date, time = "00:00:00"] = s.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm, ss] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, ss || 0);
}

export const hasTime = (s: string) => s.includes("T");

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Lundi de la semaine de `d`. */
export function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  return addDays(x, -((x.getDay() + 6) % 7));
}

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** 6 semaines (42 jours) couvrant le mois, du lundi au dimanche. */
export function monthGrid(year: number, month: number): Date[] {
  const first = startOfWeek(new Date(year, month, 1));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

const NAMES: Record<Lang, { weekdaysShort: string[]; months: string[]; days: string[]; monthsShort: string[] }> = {
  fr: {
    weekdaysShort: ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."],
    months: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
    days: ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"],
    monthsShort: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
  },
  en: {
    weekdaysShort: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    monthsShort: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  },
};
const N = (l: Lang = lang()) => NAMES[l];
export const WEEKDAYS_SHORT = N().weekdaysShort;

export const monthLabel = (y: number, m: number, l: Lang = lang()) => `${N(l).months[m]} ${y}`;
export const timeLabel = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** « samedi 20 décembre » / « Saturday 20 December ». */
export const dayLabel = (d: Date, l: Lang = lang()) => `${N(l).days[d.getDay()]} ${d.getDate()} ${N(l).months[d.getMonth()]}`;
export const shortDate = (d: Date, l: Lang = lang()) => `${d.getDate()} ${N(l).monthsShort[d.getMonth()]}`;

export function weekLabel(monday: Date): string {
  const sunday = addDays(monday, 6);
  if (monday.getMonth() === sunday.getMonth()) return `${monday.getDate()} – ${sunday.getDate()} ${monthLabel(sunday.getFullYear(), sunday.getMonth())}`;
  return `${monday.getDate()} ${N().months[monday.getMonth()]} – ${sunday.getDate()} ${monthLabel(sunday.getFullYear(), sunday.getMonth())}`;
}

/** Libellé court d'une échéance relative à aujourd'hui : « aujourd'hui 14:00 », « demain », « lun. 22 déc. ». */
export function dueLabel(due: string, today = new Date()): string {
  const d = parseLocal(due);
  const t0 = startOfDay(today);
  const diff = Math.round((startOfDay(d).getTime() - t0.getTime()) / 86_400_000);
  let day: string;
  if (diff === 0) day = t("aujourd'hui");
  else if (diff === 1) day = t("demain");
  else if (diff === -1) day = t("hier");
  else if (diff > 1 && diff < 7) day = N().days[d.getDay()];
  else day = `${WEEKDAYS_SHORT[(d.getDay() + 6) % 7]} ${shortDate(d)}${d.getFullYear() !== today.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
  return hasTime(due) ? `${day} ${timeLabel(d)}` : day;
}

export type TaskGroup = "overdue" | "today" | "tomorrow" | "week" | "later" | "none";
export const GROUP_LABELS: Record<TaskGroup, string> = {
  overdue: t("En retard"),
  today: t("Aujourd'hui"),
  tomorrow: t("Demain"),
  week: t("7 prochains jours"),
  later: t("Plus tard"),
  none: t("Sans date"),
};

export function taskGroup(due: string | null, now = new Date()): TaskGroup {
  if (!due) return "none";
  const d = parseLocal(due);
  const t0 = startOfDay(now);
  const diff = Math.floor((startOfDay(d).getTime() - t0.getTime()) / 86_400_000);
  if (diff < 0 || (diff === 0 && hasTime(due) && d < now)) return "overdue";
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff < 7) return "week";
  return "later";
}

const WEEKDAY_WORDS: Record<string, number> = {
  dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};
const EN_DAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";

/**
 * Saisie rapide : « Appeler Léa demain 14h !! » → titre, échéance, priorité.
 * Reconnaît aujourd'hui, demain, après-demain, un jour de la semaine, « 14h », « 14h30 », « 9:15 », et ! / !! / !!!.
 * L'anglais est compris aussi : « Call Lea tomorrow 2pm », « every monday », « in 3 days », « next week ».
 */
export function parseQuickTask(text: string, now = new Date()): { title: string; due: string | null; priority: number; rrule?: string } {
  let rest = ` ${text} `;
  let priority = 0;
  let rrule: string | undefined;
  rest = rest.replace(/\s(!{1,3})(?=\s)/, (_, b: string) => {
    priority = b.length;
    return " ";
  });
  let day: Date | null = null;
  const take = (re: RegExp, f: (m: RegExpMatchArray) => void) => {
    const m = rest.match(re);
    if (m) {
      f(m);
      rest = rest.replace(re, " ");
    }
  };
  // Répétition : « chaque jour », « tous les lundis », « toutes les semaines », « chaque mois »…
  take(/\s(?:chaque|tous\sles|toutes\sles)\s(jours?|semaines?|mois|ans|années?|lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?|dimanches?)(?=\s)/i, (m) => {
    const w = m[1].toLowerCase().replace(/s$/, "");
    if (w === "jour") rrule = "FREQ=DAILY";
    else if (w === "semaine") rrule = "FREQ=WEEKLY";
    else if (w === "moi" || w === "mois") rrule = "FREQ=MONTHLY";
    else if (w === "an" || w === "année") rrule = "FREQ=YEARLY";
    else if (w in WEEKDAY_WORDS) {
      const target = WEEKDAY_WORDS[w];
      // Hebdomadaire à partir de ce jour-là : la tâche revient chaque semaine le même jour.
      rrule = "FREQ=WEEKLY";
      day = addDays(startOfDay(now), (target - now.getDay() + 7) % 7);
    }
  });
  take(new RegExp(`\\severy\\s(days?|weeks?|months?|years?|(?:${EN_DAYS})s?)(?=\\s)`, "i"), (m) => {
    const w = m[1].toLowerCase().replace(/s$/, "");
    if (w === "day") rrule = "FREQ=DAILY";
    else if (w === "week") rrule = "FREQ=WEEKLY";
    else if (w === "month") rrule = "FREQ=MONTHLY";
    else if (w === "year") rrule = "FREQ=YEARLY";
    else if (w in WEEKDAY_WORDS) {
      rrule = "FREQ=WEEKLY";
      day = addDays(startOfDay(now), (WEEKDAY_WORDS[w] - now.getDay() + 7) % 7);
    }
  });
  take(/\s(?:the\s)?day\safter\stomorrow(?=\s)/i, () => (day = addDays(startOfDay(now), 2)));
  take(/\s(today|tonight)(?=\s)/i, () => (day = startOfDay(now)));
  take(/\s(tomorrow)(?=\s)/i, () => (day = addDays(startOfDay(now), 1)));
  if (!day) take(/\sin\s(\d{1,3})\s(days?|weeks?)(?=\s)/i, (m) => (day = addDays(startOfDay(now), Number(m[1]) * (/^w/i.test(m[2]) ? 7 : 1))));
  if (!day) take(/\snext\sweek(?=\s)/i, () => (day = nextMonday(now)));
  if (!day)
    take(new RegExp(`\\s(?:on\\s|next\\s)?(${EN_DAYS})(?=\\s)`, "i"), (m) => {
      const delta = (WEEKDAY_WORDS[m[1].toLowerCase()] - now.getDay() + 7) % 7 || 7;
      day = addDays(startOfDay(now), delta);
    });
  take(/\s(après-demain|apres-demain)(?=\s)/i, () => (day = addDays(startOfDay(now), 2)));
  take(/\s(aujourd'hui|aujourd’hui)(?=\s)/i, () => (day = startOfDay(now)));
  take(/\s(demain)(?=\s)/i, () => (day = addDays(startOfDay(now), 1)));
  if (!day) take(/\sdans\s(\d{1,3})\s(jours?|semaines?)(?=\s)/i, (m) => (day = addDays(startOfDay(now), Number(m[1]) * (/^s/i.test(m[2]) ? 7 : 1))));
  if (!day) take(/\s(la\s)?semaine\sprochaine(?=\s)/i, () => (day = nextMonday(now)));
  if (!day)
    take(/\s(?:le\s)?(\d{1,2})\/(\d{1,2})(?=\s)/, (m) => {
      const [dd, mm] = [Number(m[1]), Number(m[2])];
      if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return;
      let d = new Date(now.getFullYear(), mm - 1, dd);
      if (d < startOfDay(now)) d = new Date(now.getFullYear() + 1, mm - 1, dd);
      day = d;
    });
  if (!day)
    take(/\s(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?=\s)/i, (m) => {
      const target = WEEKDAY_WORDS[m[1].toLowerCase()];
      const delta = (target - now.getDay() + 7) % 7 || 7;
      day = addDays(startOfDay(now), delta);
    });
  let time = null as [number, number] | null;
  take(/\s(?:at\s)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s?(am|pm)(?=\s)/i, (m) => {
    const h = (Number(m[1]) % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0);
    time = [h, Number(m[2] ?? 0)];
  });
  if (!time) take(/\sat\s([01]?\d|2[0-3]):([0-5]\d)(?=\s)/i, (m) => (time = [Number(m[1]), Number(m[2])]));
  if (!time) take(/\s(?:à\s)?([01]?\d|2[0-3])(?:h|:)([0-5]\d)?(?=\s)/i, (m) => (time = [Number(m[1]), Number(m[2] ?? 0)]));
  if ((time || rrule) && !day) day = startOfDay(now);
  const title = rest.replace(/\s+/g, " ").trim();
  const extra = rrule ? { rrule } : {};
  if (!day) return { title, due: null, priority, ...extra };
  const d = day as Date;
  const tm = time as [number, number] | null;
  if (tm) {
    const [h, mi] = tm;
    d.setHours(h, mi);
    return { title, due: toDateTimeStr(d), priority, ...extra };
  }
  return { title, due: toDateStr(d), priority, ...extra };
}

/** Disposition des événements d'une journée en colonnes quand ils se chevauchent. */
export function layoutDay<T extends { start: Date; end: Date }>(items: T[]): (T & { col: number; cols: number })[] {
  const sorted = [...items].sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
  const out: (T & { col: number; cols: number })[] = [];
  let cluster: (T & { col: number; cols: number })[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((c) => c.col + 1));
    cluster.forEach((c) => (c.cols = cols));
    out.push(...cluster);
    cluster = [];
  };
  for (const it of sorted) {
    if (cluster.length && it.start.getTime() >= clusterEnd) flush();
    const used = new Set(cluster.filter((c) => c.end.getTime() > it.start.getTime()).map((c) => c.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...it, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, it.end.getTime());
  }
  if (cluster.length) flush();
  return out;
}

/** Nouvelle échéance au jour `d`, en gardant l'heure de l'ancienne s'il y en avait une. */
export function rescheduleDue(due: string | null, d: Date): string {
  const time = due && due.includes("T") ? due.slice(due.indexOf("T")) : "";
  return toDateStr(d) + time;
}

/** Prochain lundi (jamais aujourd'hui). */
export function nextMonday(now = new Date()): Date {
  const n = (8 - now.getDay()) % 7 || 7;
  return addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), n);
}
