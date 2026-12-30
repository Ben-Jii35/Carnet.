// Données d'une vue Diagramme : les lignes de la vue, regroupées par une propriété puis comptées ou additionnées.
import type { Database, Property, Row, ViewConfig } from "../../api/types";
import { locale, t } from "../../i18n";
import { formatScalar, groupable, groupRows, scalar, splittable, valueType, type Group } from "./logic";

export type ChartKind = "bar" | "pie";

export const CHART_LABELS: Record<ChartKind, string> = { bar: t("Barres"), pie: t("Camembert") };

/** Couleurs des parts sans couleur à elles, dans un ordre qui reste lisible pour un daltonien. */
const SLOTS = ["blue", "orange", "teal", "yellow", "pink", "green", "purple", "red"] as const;
const MAX_PIE = SLOTS.length;
const MAX_BARS = 30;

export interface Slice {
  key: string;
  label: string;
  /** Nom de couleur (`chart-…`) ; absent : la couleur d'accent, une seule série n'a rien à distinguer. */
  color?: string;
  value: number;
  /** Lignes comptées dans cette part. */
  rows: number;
}

export interface ChartData {
  slices: Slice[];
  total: number;
  /** Lignes laissées de côté : valeur négative, impossible à montrer dans un camembert. */
  dropped: number;
  /** Une ligne à plusieurs choix compte dans plusieurs parts. */
  overlapping: boolean;
}

export const chartKind = (c: ViewConfig): ChartKind => (c.chart === "pie" ? "pie" : "bar");

/** Colonnes de nombres que l'on peut additionner. */
export const chartMeasures = (db: Database, titles?: Map<string, string>): Property[] => db.properties.filter((p) => valueType(db, p, titles) === "number");

/** Regroupement par défaut d'une nouvelle vue : une sélection se lit mieux que du texte. */
export const defaultChartGroup = (db: Database, titles?: Map<string, string>): string | null => (groupable(db)[0] ?? splittable(db, titles)[0])?.id ?? null;

/** Propriété qui découpe la vue : celle choisie si elle existe encore, sinon celle par défaut. */
export function chartGroup(db: Database, config: ViewConfig, titles?: Map<string, string>): Property | undefined {
  const all = splittable(db, titles);
  return all.find((p) => p.id === config.groupBy) ?? all.find((p) => p.id === defaultChartGroup(db, titles));
}

export const chartMeasure = (db: Database, config: ViewConfig, titles?: Map<string, string>): Property | undefined =>
  config.measure ? chartMeasures(db, titles).find((p) => p.id === config.measure) : undefined;

/** Groupes dans leur ordre naturel : celui des choix, le temps pour une date. « Sans… » à la fin, et seulement s'il sert. */
function groups(db: Database, rows: Row[], prop: Property, titles?: Map<string, string>): { list: Group[]; ranked: boolean } {
  const all = groupRows(db, rows, prop.id, titles);
  const empty = prop.type === "checkbox" ? undefined : all.find((g) => g.key === "");
  const list = [...all.filter((g) => g !== empty), ...(empty?.rows.length ? [{ ...empty, color: "gray" }] : [])];
  return { list, ranked: !groupable(db).includes(prop) && valueType(db, prop, titles) !== "date" };
}

export function chartData(db: Database, rows: Row[], config: ViewConfig, titles?: Map<string, string>): ChartData {
  const prop = chartGroup(db, config, titles);
  if (!prop) return { slices: [], total: 0, dropped: 0, overlapping: false };
  const measure = chartMeasure(db, config, titles);
  const pie = chartKind(config) === "pie";
  const { list, ranked } = groups(db, rows, prop, titles);
  let dropped = 0;
  let slices: Slice[] = list.map((g) => {
    let value = g.rows.length;
    if (measure) {
      const nums = g.rows.map((r) => scalar(db, r, measure, titles)).filter((v): v is number => typeof v === "number");
      value = nums.reduce((a, b) => a + b, 0);
      // 0,1 + 0,2 : l'arrondi du calcul ne doit pas se lire.
      value = Math.round(value * 1e9) / 1e9;
    }
    return { key: g.key, label: g.label, color: g.color, value, rows: g.rows.length };
  });
  if (pie) {
    dropped = slices.filter((s) => s.value < 0).reduce((n, s) => n + s.rows, 0);
    slices = slices.filter((s) => s.value > 0);
  }
  if (ranked) slices.sort((a, b) => Number(a.key === "") - Number(b.key === "") || b.value - a.value || a.label.localeCompare(b.label, "fr", { numeric: true }));
  slices = fold(slices, pie ? MAX_PIE : MAX_BARS);
  // Dans un camembert, chaque part a sa couleur ; elle suit l'ordre fixe des emplacements.
  if (pie) {
    let i = 0;
    slices = slices.map((s) => (s.color ? s : { ...s, color: SLOTS[i++ % SLOTS.length] }));
  }
  return {
    slices,
    total: slices.reduce((n, s) => n + s.value, 0),
    dropped,
    overlapping: list.reduce((n, g) => n + g.rows.length, 0) > rows.length,
  };
}

/** Au-delà de `max`, les plus petites parts deviennent « Autres ». L'ordre des autres ne change pas. */
function fold(slices: Slice[], max: number): Slice[] {
  if (slices.length <= max) return slices;
  const kept = new Set([...slices].sort((a, b) => b.value - a.value).slice(0, max - 1));
  const rest = slices.filter((s) => !kept.has(s));
  return [
    ...slices.filter((s) => kept.has(s)),
    { key: "\u0000autres", label: t("Autres ({0})", rest.length), color: "gray", value: rest.reduce((n, s) => n + s.value, 0), rows: rest.reduce((n, s) => n + s.rows, 0) },
  ];
}

/** Valeur affichée, dans le format de la colonne additionnée. */
export const chartValue = (measure: Property | undefined, v: number) => (measure ? formatScalar(measure, v) : v.toLocaleString(locale()));

export const chartShare = (v: number, total: number) => (total > 0 ? v / total : 0).toLocaleString(locale(), { style: "percent", maximumFractionDigits: 1 });

/** Tracé SVG d'une part, d'un angle à l'autre (en tours, 0 en haut), dans un cercle de rayon `r` centré en 0. */
export function slicePath(from: number, to: number, r: number): string {
  // Un tour complet n'a ni début ni fin : deux demi-cercles.
  if (to - from >= 0.99999) return `M0 ${-r}A${r} ${r} 0 1 1 0 ${r}A${r} ${r} 0 1 1 0 ${-r}Z`;
  const at = (turn: number) => {
    const a = (turn - 0.25) * 2 * Math.PI;
    return `${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`;
  };
  return `M0 0L${at(from)}A${r} ${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(to)}Z`;
}
