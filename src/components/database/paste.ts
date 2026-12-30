// Cellules copiées d'un tableur (Excel, LibreOffice…) et collées dans un tableau : ce qui va où.
import type { Choice, Property } from "../../api/types";
import { cellValue, parseCsv, toNumber } from "./csv";
import { isComputed, newChoice } from "./logic";

export interface PastePlan {
  /** Nouveaux noms des lignes existantes. */
  titles: Record<string, string>;
  /** Par propriété, valeur de chaque ligne existante (`null` vide la cellule). */
  values: Record<string, Record<string, unknown>>;
  /** Lignes à créer sous la dernière. */
  rows: { title: string; values: Record<string, unknown> }[];
  /** Propriétés qui gagnent des choix. */
  properties: Property[];
  /** Cellules remplies, et celles dont le texte ne convient pas à la colonne. */
  filled: number;
  skipped: number;
}

/** Cellules du presse-papiers d'un tableur, ou `null` s'il ne s'agit que d'un texte simple. */
export function clipboardCells(text: string): string[][] | null {
  const body = text.replace(/\r?\n$/, "");
  if (!/[\t\n]/.test(body)) return null;
  // Une cellule qui contient un retour à la ligne arrive entre guillemets : elle compte pour une seule.
  const rows = parseCsv(body, "\t");
  return rows.length > 1 || (rows[0]?.length ?? 0) > 1 ? rows : null;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const SKIP = Symbol("sans valeur possible");

function number(raw: string): unknown {
  const percent = /%\s*$/.test(raw);
  const n = toNumber(raw.replace(/[€$£%\u202f\s]/g, ""));
  if (Number.isNaN(n)) return SKIP;
  return percent ? n / 100 : n;
}

/**
 * Répartit `cells` à partir de la ligne `at.row` (rang dans `order`) et de la colonne `at.column`
 * (`null` : le nom de la ligne). `lookup` retrouve une fiche d'une base liée par son nom.
 */
export function planPaste(
  columns: (Property | null)[],
  order: string[],
  at: { row: number; column: number },
  cells: string[][],
  lookup: (databaseId: string | undefined, title: string) => string | null,
): PastePlan {
  const plan: PastePlan = { titles: {}, values: {}, rows: [], properties: [], filled: 0, skipped: 0 };
  const choices = new Map<string, Choice[]>();
  const choiceId = (p: Property, name: string) => {
    const list = choices.get(p.id) ?? p.options.choices ?? [];
    const known = list.find((c) => fold(c.name) === fold(name));
    if (known) return known.id;
    const added = newChoice(name.trim(), list);
    choices.set(p.id, [...list, added]);
    return added.id;
  };
  const read = (p: Property, raw: string): unknown => {
    const v = raw.trim();
    if (!v) return null;
    switch (p.type) {
      case "number":
        return number(v);
      case "checkbox":
        return /^(oui|non|vrai|faux|true|false|yes|no|x|0|1)$/i.test(v) ? v === "1" || cellValue("checkbox", v) || null : SKIP;
      case "date":
        return cellValue("date", v.split(/\s/)[0]) ?? SKIP;
      case "select":
        return choiceId(p, v);
      case "multi_select":
        return v.split(/[,;]/).filter((x) => x.trim()).map((x) => choiceId(p, x));
      case "relation": {
        const ids = v.split(/[,;]/).map((x) => lookup(p.options.databaseId, x.trim())).filter((x): x is string => !!x);
        return ids.length ? ids : SKIP;
      }
      default:
        return v;
    }
  };
  cells.forEach((line, i) => {
    const id = order[at.row + i];
    const fresh: PastePlan["rows"][number] | null = id ? null : { title: "", values: {} };
    line.forEach((raw, j) => {
      const p = columns[at.column + j];
      if (p === undefined) return;
      if (p === null) {
        if (fresh) fresh.title = raw.trim();
        else if (raw.trim()) plan.titles[id] = raw.trim();
        plan.filled++;
        return;
      }
      // Un fichier ne se colle pas en texte.
      if (isComputed(p) || p.type === "file") return;
      const value = read(p, raw);
      if (value === SKIP) return void plan.skipped++;
      plan.filled++;
      if (!fresh) (plan.values[p.id] ??= {})[id] = value;
      else if (value !== null) fresh.values[p.id] = value;
    });
    if (fresh) plan.rows.push(fresh);
  });
  plan.properties = columns.filter((p): p is Property => !!p && choices.has(p.id)).map((p) => ({ ...p, options: { ...p.options, choices: choices.get(p.id) } }));
  return plan;
}

/** Fiche d'une base par son nom, sans tenir compte des accents ni des majuscules. */
export const rowByTitle = (pages: { id: string; parentId: string | null; title: string; trashedAt: number | null }[]) => (databaseId: string | undefined, title: string): string | null =>
  (databaseId && title && pages.find((p) => p.parentId === databaseId && p.trashedAt === null && fold(p.title) === fold(title))?.id) || null;

