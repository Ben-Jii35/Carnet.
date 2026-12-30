// Colonnes qui lisent une autre base : `reverse` (les fiches qui pointent vers celle-ci) et
// `rollup` (un calcul sur les fiches liées). Rien n'est enregistré : tout suit la relation d'origine.
import type { Database, Property, PropertyOptions, Row } from "../../api/types";
import { t } from "../../i18n";
import type { FValue } from "./formula";
import { formatTotal, totalKinds, totalValue, type TotalKind } from "./totals";

/** Base liée, chargée avec celle-ci. Une base peut pointer vers elle-même. */
export const linkedDb = (db: Database, id: string | undefined): Database | undefined => (id === db.page.id ? db : db.linked?.find((d) => d.page.id === id));

const indexes = new WeakMap<Row[], Map<string, Map<string, string[]>>>();

/** Pour chaque fiche visée par la relation `propertyId`, celles qui la visent. */
function backIndex(source: Database, propertyId: string): Map<string, string[]> {
  let byProperty = indexes.get(source.rows);
  if (!byProperty) indexes.set(source.rows, (byProperty = new Map()));
  let index = byProperty.get(propertyId);
  if (!index) {
    byProperty.set(propertyId, (index = new Map()));
    for (const r of source.rows) {
      const ids = r.values[propertyId];
      for (const id of Array.isArray(ids) ? ids.map(String) : []) index.set(id, [...(index.get(id) ?? []), r.page.id]);
    }
  }
  return index;
}

/** Fiches liées à une ligne, par une relation ou en sens inverse. */
export function linkedIds(db: Database, row: Row, prop: Property | undefined): string[] {
  if (prop?.type === "relation") return Array.isArray(row.values[prop.id]) ? (row.values[prop.id] as unknown[]).map(String) : [];
  const source = prop?.type === "reverse" ? linkedDb(db, prop.options.databaseId) : undefined;
  return (source && backIndex(source, prop!.options.propertyId ?? "").get(row.page.id)) ?? [];
}

/** Colonnes par lesquelles un calcul peut passer. */
export const linkProps = (db: Database) => db.properties.filter((p) => (p.type === "relation" || p.type === "reverse") && p.options.databaseId);

/** Colonnes de la base liée que l'on peut calculer. Un calcul de calcul tournerait en rond. */
export const rollupTargets = (target: Database | undefined) => (target?.properties ?? []).filter((p) => p.type !== "rollup" && p.type !== "reverse");

/** Ce que montre un calcul à sa création : le nombre de fiches liées. */
export const defaultRollup = (db: Database): PropertyOptions => ({ relationId: linkProps(db)[0]?.id });

/** Calcul choisi, et la colonne sur laquelle il porte (absente : on compte les fiches). */
export function rollupOf(db: Database, prop: Property, titles?: Map<string, string>): { relation: Property; target: Database; column?: Property; total: TotalKind | "count" } | null {
  const relation = db.properties.find((p) => p.id === prop.options.relationId);
  const target = relation && linkedDb(db, relation.options.databaseId);
  if (!relation || !target) return null;
  const column = rollupTargets(target).find((p) => p.id === prop.options.propertyId);
  if (!column) return { relation, target, total: "count" };
  const kinds = totalKinds(target, column, titles);
  return { relation, target, column, total: kinds.find((k) => k === prop.options.total) ?? kinds[0] };
}

const byId = new WeakMap<Row[], Map<string, Row>>();
const rowsOf = (d: Database) => {
  let m = byId.get(d.rows);
  if (!m) byId.set(d.rows, (m = new Map(d.rows.map((r) => [r.page.id, r]))));
  return m;
};

/** Résultat pour une ligne : la valeur, pour trier et filtrer, et le texte à montrer. */
export function rollupResult(db: Database, row: Row, prop: Property, titles?: Map<string, string>): { value: FValue; text: string } {
  const r = rollupOf(db, prop, titles);
  if (!r) return { value: null, text: "" };
  const known = rowsOf(r.target);
  const rows = linkedIds(db, row, r.relation).flatMap((id) => known.get(id) ?? []);
  if (!r.column || r.total === "count") return { value: rows.length, text: String(rows.length) };
  const value = totalValue(r.target, rows, r.column, r.total, titles);
  return { value, text: formatTotal(r.column, r.total, value) };
}

/**
 * Choisir des fiches dans une colonne `reverse` modifie la relation d'en face. `wanted` : les fiches
 * liées à chaque ligne. Renvoie les nouvelles valeurs de la relation, et les anciennes pour annuler.
 */
export function reverseEdits(db: Database, prop: Property, wanted: Record<string, string[]>): { next: Record<string, string[] | null>; old: Record<string, string[] | null> } {
  const source = linkedDb(db, prop.options.databaseId);
  const relation = prop.options.propertyId ?? "";
  const next: Record<string, string[] | null> = {};
  const old: Record<string, string[] | null> = {};
  const current = (r: Row) => next[r.page.id] ?? (r.page.id in next ? [] : Array.isArray(r.values[relation]) ? (r.values[relation] as string[]) : []);
  for (const [target, ids] of Object.entries(wanted)) {
    for (const r of source?.rows ?? []) {
      const has = current(r).includes(target);
      if (has === ids.includes(r.page.id)) continue;
      old[r.page.id] ??= (r.values[relation] as string[] | undefined) ?? null;
      const list = has ? current(r).filter((x) => x !== target) : [...current(r), target];
      next[r.page.id] = list.length ? list : null;
    }
  }
  return { next, old };
}

/** Nom proposé pour la colonne d'en face. */
export const reverseName = (source: string) => source.trim() || t("Fiches liées");
