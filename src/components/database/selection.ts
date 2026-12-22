// Sélection de lignes dans un tableau, et valeur commune à plusieurs lignes.
import type { Property, Row } from "../../api/types";

/** Coche ou décoche une ligne ; avec `range`, toutes celles depuis la dernière cochée (`anchor`). */
export function toggleRow(selected: ReadonlySet<string>, order: string[], id: string, anchor: string | null, range: boolean): Set<string> {
  const next = new Set(selected);
  const on = !selected.has(id);
  const [a, b] = [anchor === null ? -1 : order.indexOf(anchor), order.indexOf(id)];
  const ids = range && a >= 0 && b >= 0 ? order.slice(Math.min(a, b), Math.max(a, b) + 1) : [id];
  for (const x of ids) {
    if (on || ids.length > 1) next.add(x);
    else next.delete(x);
  }
  return next;
}

const isList = (p: Property) => p.type === "multi_select" || p.type === "relation";
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Valeur partagée par toutes les lignes ; pour une liste, les éléments qu'elles ont en commun. */
export function commonValue(rows: Row[], p: Property): unknown {
  if (!rows.length) return undefined;
  const values = rows.map((r) => r.values[p.id]);
  if (isList(p)) return list(values[0]).filter((x) => values.every((v) => list(v).includes(x)));
  return values.every((v) => JSON.stringify(v) === JSON.stringify(values[0])) ? values[0] : undefined;
}

/**
 * Nouvelle valeur de chaque ligne quand on passe la valeur commune à `value`.
 * Pour une liste, seuls les éléments ajoutés ou retirés changent : chaque ligne garde les siens.
 */
export function bulkValues(rows: Row[], p: Property, value: unknown): Record<string, unknown> {
  if (!isList(p) || value === null) return Object.fromEntries(rows.map((r) => [r.page.id, value ?? null]));
  const before = list(commonValue(rows, p));
  const after = list(value);
  return Object.fromEntries(
    rows.map((r) => {
      const own = list(r.values[p.id]);
      const next = [...own.filter((x) => !before.includes(x) || after.includes(x)), ...after.filter((x) => !own.includes(x))];
      return [r.page.id, next.length ? next : null];
    }),
  );
}
