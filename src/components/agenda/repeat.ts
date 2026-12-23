// Règles de répétition (iCalendar) telles que Carnet les propose : rythme, jours de la semaine, dernier jour.
import { t } from "../../i18n";
import { parseLocal, shortDate, WEEKDAYS_SHORT } from "./dates";

export type Unit = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export const DAY_CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

export interface Repeat {
  unit: Unit;
  every: number;
  /** Jours choisis d'une répétition par semaine ; vide : le jour de la première date. */
  days: string[];
  /** Dernier jour possible (« 2027-06-30 »), ou vide. */
  until: string;
}

export const PRESETS: { rule: string; label: string }[] = [
  { rule: "FREQ=DAILY", label: t("Chaque jour") },
  { rule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", label: t("Du lundi au vendredi") },
  { rule: "FREQ=WEEKLY", label: t("Chaque semaine") },
  { rule: "FREQ=WEEKLY;INTERVAL=2", label: t("Toutes les deux semaines") },
  { rule: "FREQ=MONTHLY", label: t("Chaque mois") },
  { rule: "FREQ=YEARLY", label: t("Chaque année") },
];

/** Lit une règle ; `null` si elle dépasse ce que Carnet sait régler (3e mardi du mois, nombre de fois…). */
export function parseRepeat(rule: string): Repeat | null {
  const r: Repeat = { unit: "DAILY", every: 1, days: [], until: "" };
  let known = false;
  for (const part of rule.split(";").filter(Boolean)) {
    const [k, v = ""] = part.split("=");
    if (k === "FREQ" && ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(v)) {
      r.unit = v as Unit;
      known = true;
    } else if (k === "INTERVAL" && Number(v) > 0) r.every = Number(v);
    else if (k === "UNTIL" && /^\d{8}/.test(v)) r.until = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
    else if (k === "BYDAY" && v.split(",").every((d) => DAY_CODES.includes(d))) r.days = v.split(",");
    else if (k !== "WKST") return null;
  }
  return known && (r.unit === "WEEKLY" || !r.days.length) ? r : null;
}

/** `timed` : la dernière date a une heure, la limite couvre alors toute sa journée. */
export function buildRepeat(r: Repeat, timed: boolean): string {
  const days = r.unit === "WEEKLY" ? DAY_CODES.filter((d) => r.days.includes(d)) : [];
  return [
    `FREQ=${r.unit}`,
    r.every > 1 ? `INTERVAL=${r.every}` : "",
    days.length ? `BYDAY=${days.join(",")}` : "",
    r.until ? `UNTIL=${r.until.replace(/-/g, "")}${timed ? "T235959" : ""}` : "",
  ]
    .filter(Boolean)
    .join(";");
}

/** Accorde la fin de la série à l'événement, quand « journée entière » vient de changer. */
export function matchUntil(rule: string | null, timed: boolean): string | null {
  const until = rule?.match(/UNTIL=([^;]*)/)?.[1];
  const r = rule && until && until.includes("T") !== timed ? parseRepeat(rule) : null;
  return r ? buildRepeat(r, timed) : rule;
}

/** Code du jour d'une date (« 2027-01-05 » → « TU »). */
export const dayCode = (date: string) => DAY_CODES[(parseLocal(date).getDay() + 6) % 7];

const EVERY: Record<Unit, string> = {
  DAILY: t("Tous les {0} jours"),
  WEEKLY: t("Toutes les {0} semaines"),
  MONTHLY: t("Tous les {0} mois"),
  YEARLY: t("Tous les {0} ans"),
};

/** « Toutes les 2 semaines (mar., jeu.), jusqu'au 30 juin 2027 ». */
export function repeatLabel(rule: string | null): string {
  if (!rule) return "";
  const r = parseRepeat(rule);
  if (!r) return t("Répétition personnalisée");
  const base = buildRepeat({ ...r, until: "" }, false);
  const single = PRESETS.find((p) => p.rule === `FREQ=${r.unit}`)!.label;
  const rhythm =
    PRESETS.find((p) => p.rule === base)?.label ??
    (r.every > 1 ? EVERY[r.unit].replace("{0}", String(r.every)) : single) + (r.days.length ? ` (${r.days.map((d) => WEEKDAYS_SHORT[DAY_CODES.indexOf(d)]).join(", ")})` : "");
  if (!r.until) return rhythm;
  const end = parseLocal(r.until);
  return t("{0}, jusqu'au {1}", rhythm, `${shortDate(end)} ${end.getFullYear()}`);
}
