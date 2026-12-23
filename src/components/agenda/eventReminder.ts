// Rappel d'un événement : minutes avant son début, ou avant minuit pour une journée entière.
import { t } from "../../i18n";

export const NO_REMINDER = -1;
const HOUR = 60;
const DAY = 24 * HOUR;

const TIMED: [number, string][] = [
  [0, t("À l'heure du début")],
  [5, t("{0} minutes avant", 5)],
  [10, t("{0} minutes avant", 10)],
  [15, t("{0} minutes avant", 15)],
  [30, t("{0} minutes avant", 30)],
  [HOUR, t("1 heure avant")],
  [2 * HOUR, t("{0} heures avant", 2)],
  [DAY, t("La veille à la même heure")],
  [2 * DAY, t("{0} jours avant", 2)],
  [7 * DAY, t("Une semaine avant")],
];
// À 9 h : 9 heures après minuit le jour même, 15 heures avant la veille.
const ALL_DAY: [number, string][] = [
  [-9 * HOUR, t("Le jour même à 9 h")],
  [DAY - 9 * HOUR, t("La veille à 9 h")],
  [2 * DAY - 9 * HOUR, t("{0} jours avant à 9 h", 2)],
  [7 * DAY - 9 * HOUR, t("Une semaine avant à 9 h")],
];

function duration(min: number): string {
  if (min % DAY === 0) return t("{0} jours avant", min / DAY);
  if (min % HOUR === 0) return t("{0} heures avant", min / HOUR);
  return t("{0} minutes avant", min);
}

/** Ce que donne le réglage général, pour que « par défaut » ne soit pas un mystère. */
function defaultLabel(allDay: boolean, general: { eventsBefore: number; dayTasksAt: string }): string {
  if (!general.eventsBefore || (allDay && !general.dayTasksAt)) return t("Par défaut (aucun)");
  if (allDay) return t("Par défaut (le jour même à {0} h)", Number(general.dayTasksAt.slice(0, 2)));
  return t("Par défaut ({0} min avant)", general.eventsBefore);
}

/** Choix du menu ; un rappel importé hors liste garde sa propre ligne. */
export function reminderChoices(allDay: boolean, current: number | null, general: { eventsBefore: number; dayTasksAt: string }): [number | null, string][] {
  const list = allDay ? ALL_DAY : TIMED;
  const other = current !== null && current !== NO_REMINDER && !list.some(([m]) => m === current);
  return [
    [null, defaultLabel(allDay, general)],
    [NO_REMINDER, t("Pas de rappel")],
    ...list,
    ...(other ? [[current, current > 0 ? duration(current) : t("Personnalisé")] as [number, string]] : []),
  ];
}
