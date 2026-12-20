import { t as tl } from "../../i18n";
/** Dates tapées après « @ » : « demain », « lundi », « 25 déc », « 25/12 », « dans 3 jours »… */

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const DAYS_EN = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS_EN = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTHS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];

const at = (now: Date, n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);

const RELATIVE: [string, number][] = [
  ["aujourd'hui", 0],
  ["demain", 1],
  ["apres-demain", 2],
  ["hier", -1],
  ["avant-hier", -2],
  ["today", 0],
  ["tomorrow", 1],
  ["yesterday", -1],
];

function valid(y: number, m: number, d: number): Date | null {
  const r = new Date(y, m, d);
  return r.getFullYear() === y && r.getMonth() === m && r.getDate() === d ? r : null;
}

/** Sans année, on prend la prochaine occurrence (ou aujourd'hui). */
function upcoming(now: Date, m: number, d: number): Date | null {
  const y = now.getFullYear();
  const r = valid(y, m, d);
  if (!r) return valid(y + 1, m, d);
  return r < at(now, 0) ? valid(y + 1, m, d) : r;
}

/** Jusqu'à trois dates suggérées pour la saisie `query` (vide si rien ne ressemble à une date). */
export function dateSuggestions(query: string, now = new Date()): Date[] {
  const q = norm(query).replace(/\s+/g, " ").replace(/'/g, "'");
  if (q.length < 2) return [];
  const out: Date[] = [];
  const push = (d: Date | null) => {
    if (d && !out.some((x) => x.getTime() === d.getTime())) out.push(d);
  };

  for (const [word, n] of RELATIVE) if (word.startsWith(q) || (q === "auj" && n === 0)) push(at(now, n));

  let m = /^dans (\d{1,3}) ?(j|jours?|s|sem|semaines?)?$/.exec(q);
  if (m) push(at(now, Number(m[1]) * (m[2]?.startsWith("s") ? 7 : 1)));
  m = /^in (\d{1,3}) ?(d|days?|w|weeks?)?$/.exec(q);
  if (m) push(at(now, Number(m[1]) * (m[2]?.startsWith("w") ? 7 : 1)));

  m = /^(next|last) ([a-z]+)$/.exec(q);
  if (m && m[2].length >= 2)
    DAYS_EN.forEach((day, wd) => {
      if (!day.startsWith(m![2])) return;
      let diff = (wd - now.getDay() + 7) % 7;
      if (m![1] === "last") diff = diff === 0 ? -7 : diff - 7;
      else if (diff === 0) diff = 7;
      push(at(now, diff));
    });

  m = /^([a-z]+)(?: (prochain|dernier))?$/.exec(q);
  if (m) {
    [...DAYS, ...DAYS_EN].forEach((day, i) => {
      const wd = i % 7;
      if (!day.startsWith(m![1]) || m![1].length < 2) return;
      let diff = (wd - now.getDay() + 7) % 7;
      if (m![2] === "dernier") diff = diff === 0 ? -7 : diff - 7;
      else if (diff === 0) diff = 7;
      push(at(now, diff));
    });
  }

  m = /^(\d{1,2}) ?([a-z]+)\.?(?: (\d{4}))?$/.exec(q);
  if (m && m[2].length >= 3) {
    let mi = MONTHS.findIndex((x) => x.startsWith(m![2]));
    if (mi < 0) mi = MONTHS_EN.findIndex((x) => x.startsWith(m![2]));
    if (mi >= 0) push(m[3] ? valid(Number(m[3]), mi, Number(m[1])) : upcoming(now, mi, Number(m[1])));
  }

  m = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?$/.exec(q);
  if (m) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : null;
    push(y ? valid(y, Number(m[2]) - 1, Number(m[1])) : upcoming(now, Number(m[2]) - 1, Number(m[1])));
  }

  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(q);
  if (m) push(valid(Number(m[1]), Number(m[2]) - 1, Number(m[3])));

  return out.slice(0, 3);
}

/** « Aujourd'hui », « Demain », « Hier » ou rien. */
export function relativeName(d: Date, now = new Date()): string | null {
  const diff = Math.round((at(d, 0).getTime() - at(now, 0).getTime()) / 86_400_000);
  return ({ 0: tl("Aujourd'hui"), 1: tl("Demain"), [-1]: tl("Hier") } as Record<number, string>)[diff] ?? null;
}
