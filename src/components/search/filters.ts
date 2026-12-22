// Filtres de la recherche : type de page, catégorie, date de modification.
import type { PageMeta, SearchFilters } from "../../api/types";
import { t } from "../../i18n";

export type Period = "today" | "week" | "month" | "year";

export const PERIODS: [Period, string][] = [
  ["today", t("Modifiées aujourd'hui")],
  ["week", t("Ces 7 derniers jours")],
  ["month", t("Ces 30 derniers jours")],
  ["year", t("Cette année")],
];

/** Début de la période (ms), à minuit heure locale. */
export function periodStart(p: Period, now = new Date()): number {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  if (p === "year") return new Date(y, 0, 1).getTime();
  return new Date(y, m, d - { today: 0, week: 6, month: 29 }[p]).getTime();
}

export function matchesFilters(p: PageMeta, f: SearchFilters, assigned: Record<string, string[]>): boolean {
  return (!f.kind || p.kind === f.kind) && (!f.category || !!assigned[p.id]?.includes(f.category)) && (!f.since || p.updatedAt >= f.since);
}
