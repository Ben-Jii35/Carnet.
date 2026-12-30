// Calculs au bas des colonnes du tableau (somme, moyenne, lignes cochées…), refaits à chaque affichage.
import type { Database, Property, Row } from "../../api/types";
import { locale, t } from "../../i18n";
import type { FValue } from "./formula";
import { formatScalar, scalar, valueType } from "./logic";

export type TotalKind =
  | "sum" | "avg" | "median" | "min" | "max"
  | "earliest" | "latest"
  | "checked" | "unchecked" | "checkedPct"
  | "filled" | "empty" | "filledPct" | "unique";

/** Nom complet dans le menu, et étiquette courte devant le résultat. */
export const TOTAL_LABELS: Record<TotalKind, { label: string; short: string }> = {
  sum: { label: t("Somme"), short: t("Somme") },
  avg: { label: t("Valeur moyenne"), short: t("Moy.") },
  median: { label: t("Médiane"), short: t("Médiane") },
  min: { label: t("Plus petite valeur"), short: t("Min.") },
  max: { label: t("Plus grande valeur"), short: t("Max.") },
  earliest: { label: t("Date la plus ancienne"), short: t("Première") },
  latest: { label: t("Date la plus tardive"), short: t("Dernière") },
  checked: { label: t("Cases cochées"), short: t("Cochées") },
  unchecked: { label: t("Cases non cochées"), short: t("Non cochées") },
  checkedPct: { label: t("Part de cases cochées"), short: t("Cochées") },
  filled: { label: t("Cellules remplies"), short: t("Remplies") },
  empty: { label: t("Cellules vides"), short: t("Vides") },
  filledPct: { label: t("Part de cellules remplies"), short: t("Remplies") },
  unique: { label: t("Valeurs différentes"), short: t("Différentes") },
};

const COUNTS: TotalKind[] = ["filled", "empty", "filledPct", "unique"];

/** Calculs qui ont un sens pour une colonne. */
export function totalKinds(db: Database, prop: Property, titles?: Map<string, string>): TotalKind[] {
  switch (valueType(db, prop, titles)) {
    case "number":
      return ["sum", "avg", "median", "min", "max", ...COUNTS];
    case "date":
      return ["earliest", "latest", ...COUNTS];
    case "checkbox":
      return ["checked", "unchecked", "checkedPct"];
    default:
      return COUNTS;
  }
}

const COUNTED = new Set<TotalKind>(["filled", "empty", "unique", "checked", "unchecked"]);
const RATIO = new Set<TotalKind>(["filledPct", "checkedPct"]);

/** Résultat brut, `null` s'il n'y a rien à calculer. Une part vaut entre 0 et 1. */
export function totalValue(db: Database, rows: Row[], prop: Property, kind: TotalKind, titles?: Map<string, string>): FValue {
  const values = rows.map((r) => scalar(db, r, prop, titles));
  const filled = values.filter((v) => v !== null && v !== "");
  const share = (n: number) => (values.length ? n / values.length : 0);
  switch (kind) {
    case "filled": return filled.length;
    case "empty": return values.length - filled.length;
    case "filledPct": return share(filled.length);
    case "unique": return new Set(filled).size;
    case "checked": return values.filter((v) => v === true).length;
    case "unchecked": return values.filter((v) => v !== true).length;
    case "checkedPct": return share(values.filter((v) => v === true).length);
    case "earliest":
    case "latest": {
      const dates = filled.filter((v) => typeof v === "string").sort();
      return (kind === "earliest" ? dates[0] : dates[dates.length - 1]) ?? null;
    }
  }
  const nums = filled.filter((v) => typeof v === "number").sort((a, b) => a - b);
  if (!nums.length) return kind === "sum" ? 0 : null;
  const sum = nums.reduce((a, b) => a + b, 0);
  const mid = nums.length >> 1;
  // Deux décimales suffisent à une moyenne (quatre pour un pourcentage, stocké entre 0 et 1).
  const f = prop.options.format === "percent" ? 1e4 : 100;
  const short = (n: number) => Math.round(n * f) / f;
  switch (kind) {
    case "sum": return sum;
    case "avg": return short(sum / nums.length);
    case "median": return short(nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2);
    case "min": return nums[0];
    case "max": return nums[nums.length - 1];
  }
}

/** Résultat tel qu'il s'affiche. */
export function formatTotal(prop: Property, kind: TotalKind, value: FValue): string {
  if (value === null) return "";
  if (typeof value === "number" && RATIO.has(kind)) return value.toLocaleString(locale(), { style: "percent", maximumFractionDigits: 0 });
  if (typeof value === "number" && COUNTED.has(kind)) return value.toLocaleString(locale());
  return formatScalar(prop, value);
}

/** Résultat mis en forme, vide s'il n'y a rien à calculer. */
export const computeTotal = (db: Database, rows: Row[], prop: Property, kind: TotalKind, titles?: Map<string, string>): string =>
  formatTotal(prop, kind, totalValue(db, rows, prop, kind, titles));
