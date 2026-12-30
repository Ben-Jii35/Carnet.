import { addDays, startOfDay, startOfWeek, toDateStr } from "../agenda/dates";
import type { Choice, Database, FileValue, Filter, Property, Row, Sort, ViewConfig } from "../../api/types";
import { displayTitle } from "../../stores/tree";
import { FormulaError, runFormula, type FValue } from "./formula";
import { linkedIds, rollupOf, rollupResult } from "./links";
import { locale, t } from "../../i18n";

export const TITLE = "title";

export const TYPE_LABELS: Record<Property["type"], string> = {
  text: t("Texte"),
  number: t("Nombre"),
  date: "Date",
  select: t("Sélection"),
  multi_select: t("Multi-sélection"),
  checkbox: t("Case à cocher"),
  url: "URL",
  relation: "Relation",
  rollup: t("Total d'une relation"),
  formula: t("Formule"),
  file: t("Fichier ou image"),
  created: t("Créée le"),
  modified: t("Modifiée le"),
  reverse: t("Relation inverse"),
};

/** Types que l'on ajoute soi-même. L'inverse d'une relation se demande dans les réglages de la relation. */
export const ADDABLE = (Object.keys(TYPE_LABELS) as Property["type"][]).filter((x) => x !== "reverse");

/** Colonnes remplies par Carnet : on n'y écrit pas. */
export const isComputed = (p: Pick<Property, "type">) => ["reverse", "rollup", "formula", "created", "modified"].includes(p.type);

export const COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const;
export const COLOR_LABELS: Record<(typeof COLORS)[number], string> = {
  gray: t("Gris"),
  brown: t("Marron"),
  orange: t("Orange"),
  yellow: t("Jaune"),
  green: t("Vert"),
  blue: t("Bleu"),
  purple: t("Violet"),
  pink: t("Rose"),
  red: t("Rouge"),
};

/** Nouvelle option d'une sélection, d'une couleur pas encore prise tant qu'il en reste. */
export const newChoice = (name: string, existing: Choice[]): Choice => ({
  id: crypto.randomUUID(),
  name,
  color: COLORS.find((c) => !existing.some((x) => x.color === c)) ?? COLORS[existing.length % COLORS.length],
});

/** La propriété avec une option remplacée, ou retirée (`null`). */
export const withChoice = (prop: Property, id: string, choice: Choice | null): Property => ({
  ...prop,
  options: { ...prop.options, choices: (prop.options.choices ?? []).flatMap((c) => (c.id !== id ? [c] : choice ? [choice] : [])) },
});

export const choiceName = (p: Property, id: unknown) => p.options.choices?.find((c) => c.id === id)?.name ?? "";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Propriété désignée par un nom dans une formule : nom exact, sinon sans tenir compte des accents ni des majuscules. */
export const findProperty = (db: Database, name: string): Property | undefined =>
  db.properties.find((p) => p.name === name) ?? db.properties.find((p) => fold(p.name.trim()) === fold(name.trim()));

/** Résultat d'une formule pour une ligne, ou la raison pour laquelle elle ne se calcule pas. */
export function formulaResult(db: Database, row: Row, prop: Property, titles?: Map<string, string>, within: string[] = []): { value: FValue } | { error: string } {
  const path = [...within, prop.id];
  return runFormula(prop.options.expression ?? "", (name) => {
    const p = findProperty(db, name);
    if (!p) {
      if (["nom", "titre", "name", "title"].includes(fold(name))) return displayTitle(row.page);
      throw new FormulaError(t("Propriété inconnue : {0}", name));
    }
    if (p.type !== "formula") return scalar(db, row, p, titles);
    if (path.includes(p.id)) throw new FormulaError(t("La formule tourne en rond : « {0} » dépend d'elle-même", p.name));
    const r = formulaResult(db, row, p, titles, path);
    if ("error" in r) throw new FormulaError(r.error);
    return r.value;
  });
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Type à utiliser pour filtrer ou totaliser : celui du résultat pour une formule (première ligne non vide). */
export function valueType(db: Database, prop: Property, titles?: Map<string, string>): Property["type"] {
  if (prop.type === "created" || prop.type === "modified") return "date";
  if (prop.type === "reverse") return "relation";
  if (prop.type === "rollup") {
    const total = rollupOf(db, prop, titles)?.total;
    return total === "earliest" || total === "latest" ? "date" : "number";
  }
  if (prop.type !== "formula") return prop.type;
  for (const row of db.rows) {
    const v = scalar(db, row, prop, titles);
    if (v === null || v === "") continue;
    return typeof v === "number" ? "number" : typeof v === "boolean" ? "checkbox" : DATE_RE.test(v) ? "date" : "text";
  }
  return "text";
}

/** Valeur « simple » d'une cellule, utilisée par les formules, les tris et les filtres. */
export function scalar(db: Database, row: Row, prop: Property | undefined, titles?: Map<string, string>): FValue {
  if (!prop) return displayTitle(row.page);
  const raw = row.values[prop.id];
  switch (prop.type) {
    case "number":
      return typeof raw === "number" ? raw : null;
    case "checkbox":
      return raw === true;
    case "select":
      return raw ? choiceName(prop, raw) || null : null;
    case "multi_select":
      return Array.isArray(raw) ? raw.map((id) => choiceName(prop, id)).filter(Boolean).join(", ") : null;
    case "relation":
      return Array.isArray(raw) ? raw.map((id) => titles?.get(String(id)) ?? "").filter(Boolean).join(", ") : null;
    case "reverse":
      return linkedIds(db, row, prop).map((id) => titles?.get(id) ?? "").filter(Boolean).join(", ") || null;
    case "rollup":
      return rollupResult(db, row, prop, titles).value;
    case "created":
      return toDateStr(new Date(row.page.createdAt));
    case "modified":
      return toDateStr(new Date(row.page.updatedAt));
    case "file":
      return filesOf(raw).map((f) => f.name).join(", ") || null;
    case "formula": {
      const r = formulaResult(db, row, prop, titles);
      return "error" in r ? null : r.value;
    }
    default:
      return typeof raw === "string" && raw !== "" ? raw : null;
  }
}

export function formatScalar(prop: Property | undefined, v: FValue): string {
  if (v === null) return "";
  // Date tirée d'une autre colonne ou de la fiche elle-même : elle s'écrit comme les autres.
  if (typeof v === "string" && prop && ["rollup", "created", "modified"].includes(prop.type)) return formatScalar({ ...prop, type: "date" }, v);
  if ((prop?.type === "number" || prop?.type === "formula") && typeof v === "number") {
    if (prop.options.format === "percent") return `${(v * 100).toLocaleString(locale(), { maximumFractionDigits: 2 })} %`;
    if (prop.options.format === "euro") return v.toLocaleString(locale(), { style: "currency", currency: "EUR" });
    return v.toLocaleString(locale(), { maximumFractionDigits: 6 });
  }
  if ((prop?.type === "date" || (prop?.type === "formula" && DATE_RE.test(String(v)))) && typeof v === "string") {
    const d = new Date(`${v}T00:00:00`);
    return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
  }
  if (typeof v === "boolean") return v ? t("Oui") : t("Non");
  if (typeof v === "number") return v.toLocaleString(locale(), { maximumFractionDigits: 6 });
  return String(v);
}

/** Fichiers d'une cellule. */
export const filesOf = (raw: unknown): FileValue[] => (Array.isArray(raw) ? (raw as FileValue[]).filter((f) => typeof f?.fileId === "string") : []);

/** Opérateurs de filtre proposés pour chaque type. */
export function filterOps(prop: Property | undefined): { op: string; label: string; needsValue: boolean }[] {
  const empty = [
    { op: "empty", label: t("est vide"), needsValue: false },
    { op: "not_empty", label: t("n'est pas vide"), needsValue: false },
  ];
  switch (prop?.type) {
    case "number":
      return [
        { op: "eq", label: "=", needsValue: true },
        { op: "neq", label: "≠", needsValue: true },
        { op: "gt", label: ">", needsValue: true },
        { op: "lt", label: "<", needsValue: true },
        { op: "gte", label: "≥", needsValue: true },
        { op: "lte", label: "≤", needsValue: true },
        ...empty,
      ];
    case "date":
      return [
        { op: "eq", label: t("est le"), needsValue: true },
        { op: "before", label: t("avant le"), needsValue: true },
        { op: "after", label: t("après le"), needsValue: true },
        { op: "within", label: t("tombe"), needsValue: true },
        ...empty,
      ];
    case "checkbox":
      return [
        { op: "checked", label: t("est cochée"), needsValue: false },
        { op: "unchecked", label: t("n'est pas cochée"), needsValue: false },
      ];
    case "select":
      return [{ op: "is", label: t("est"), needsValue: true }, { op: "is_not", label: t("n'est pas"), needsValue: true }, ...empty];
    case "file":
      return empty;
    case "multi_select":
      return [{ op: "has", label: t("contient"), needsValue: true }, { op: "has_not", label: t("ne contient pas"), needsValue: true }, ...empty];
    default:
      return [
        { op: "contains", label: t("contient"), needsValue: true },
        { op: "not_contains", label: t("ne contient pas"), needsValue: true },
        { op: "eq", label: t("est"), needsValue: true },
        ...empty,
      ];
  }
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Périodes d'un filtre « tombe », toujours comptées depuis aujourd'hui. */
export const PERIODS: { id: string; label: string }[] = [
  { id: "today", label: t("aujourd'hui") },
  { id: "tomorrow", label: t("demain") },
  { id: "yesterday", label: t("hier") },
  { id: "past", label: t("avant aujourd'hui (en retard)") },
  { id: "future", label: t("aujourd'hui ou plus tard") },
  { id: "this_week", label: t("cette semaine") },
  { id: "next_week", label: t("la semaine prochaine") },
  { id: "last_week", label: t("la semaine dernière") },
  { id: "next_7", label: t("dans les 7 prochains jours") },
  { id: "last_7", label: t("dans les 7 derniers jours") },
  { id: "this_month", label: t("ce mois-ci") },
  { id: "next_month", label: t("le mois prochain") },
  { id: "last_month", label: t("le mois dernier") },
];

/** Premier et dernier jour d'une période, tous deux compris ; `null` : sans limite de ce côté. */
export function periodBounds(id: string, now = new Date()): [string | null, string | null] | null {
  const day = startOfDay(now);
  const from = (start: Date, days: number): [string, string] => [toDateStr(start), toDateStr(addDays(start, days - 1))];
  const week = startOfWeek(day);
  const month = (n: number): [string, string] => [
    toDateStr(new Date(day.getFullYear(), day.getMonth() + n, 1)),
    toDateStr(new Date(day.getFullYear(), day.getMonth() + n + 1, 0)),
  ];
  switch (id) {
    case "today": return from(day, 1);
    case "tomorrow": return from(addDays(day, 1), 1);
    case "yesterday": return from(addDays(day, -1), 1);
    case "past": return [null, toDateStr(addDays(day, -1))];
    case "future": return [toDateStr(day), null];
    case "this_week": return from(week, 7);
    case "next_week": return from(addDays(week, 7), 7);
    case "last_week": return from(addDays(week, -7), 7);
    case "next_7": return from(day, 7);
    case "last_7": return from(addDays(day, -6), 7);
    case "this_month": return month(0);
    case "next_month": return month(1);
    case "last_month": return month(-1);
  }
  return null;
}

const NO_VALUE = new Set(["empty", "not_empty", "checked", "unchecked"]);

/** Un filtre dont la propriété a disparu, ou dont la valeur reste à choisir, ne compte pas. */
function isComplete(db: Database, f: Filter): boolean {
  if (f.propertyId !== TITLE && !db.properties.some((p) => p.id === f.propertyId)) return false;
  return NO_VALUE.has(f.op) || (f.value !== undefined && f.value !== null && f.value !== "");
}

export function matches(db: Database, row: Row, f: Filter, titles?: Map<string, string>): boolean {
  const prop = f.propertyId === TITLE ? undefined : db.properties.find((p) => p.id === f.propertyId);
  const raw = prop ? row.values[prop.id] : row.page.title;
  const v = scalar(db, row, prop, titles);
  const isEmpty = v === null || v === "" || (Array.isArray(raw) && raw.length === 0);
  switch (f.op) {
    case "empty": return isEmpty;
    case "not_empty": return !isEmpty;
    case "checked": return v === true;
    case "unchecked": return v !== true;
    case "is": return raw === f.value;
    case "is_not": return raw !== f.value;
    case "has": return Array.isArray(raw) && raw.includes(f.value);
    case "has_not": return !(Array.isArray(raw) && raw.includes(f.value));
  }
  if (f.op === "within") {
    const bounds = periodBounds(String(f.value));
    if (!bounds) return true;
    const d = typeof v === "string" ? v.slice(0, 10) : "";
    return DATE_RE.test(d) && (bounds[0] === null || d >= bounds[0]) && (bounds[1] === null || d <= bounds[1]);
  }
  // Valeur calculée : son type se voit au résultat.
  const formula = !!prop && isComputed(prop);
  if (prop?.type === "number" || (formula && (typeof v === "number" || ["gt", "lt", "gte", "lte"].includes(f.op)))) {
    const a = typeof v === "number" ? v : NaN;
    const b = Number(f.value);
    switch (f.op) {
      case "eq": return a === b;
      case "neq": return a !== b;
      case "gt": return a > b;
      case "lt": return a < b;
      case "gte": return a >= b;
      case "lte": return a <= b;
    }
  }
  if (prop?.type === "date" || (formula && (["before", "after"].includes(f.op) || (typeof v === "string" && DATE_RE.test(v))))) {
    const a = typeof v === "string" ? v : "";
    const b = String(f.value);
    if (!a) return false;
    if (f.op === "eq") return a === b;
    if (f.op === "before") return a < b;
    if (f.op === "after") return a > b;
  }
  const a = norm(String(v ?? ""));
  const b = norm(String(f.value));
  switch (f.op) {
    case "contains": return a.includes(b);
    case "not_contains": return !a.includes(b);
    case "eq": return a === b;
    case "neq": return a !== b;
  }
  return true;
}

function compare(a: FValue, b: FValue): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1; // les vides à la fin
  if (b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b), "fr", { sensitivity: "base", numeric: true });
}

export function sortRows(db: Database, rows: Row[], sorts: Sort[], titles?: Map<string, string>): Row[] {
  if (!sorts.length) return [...rows].sort((a, b) => a.page.position - b.page.position);
  const props = sorts.map((s) => (s.propertyId === TITLE ? undefined : db.properties.find((p) => p.id === s.propertyId)));
  return [...rows].sort((ra, rb) => {
    for (let i = 0; i < sorts.length; i++) {
      if (sorts[i].propertyId !== TITLE && !props[i]) continue;
      const va = scalar(db, ra, props[i], titles);
      const vb = scalar(db, rb, props[i], titles);
      let c = compare(va, vb);
      if (va !== null && vb !== null && sorts[i].direction === "desc") c = -c;
      if (c) return c;
    }
    return ra.page.position - rb.page.position;
  });
}

/** Lignes visibles d'une vue : filtres (tous, ou au moins un si `match` vaut « any ») puis tris. */
export function applyView(db: Database, config: ViewConfig, titles?: Map<string, string>): Row[] {
  const filters = (config.filters ?? []).filter((f) => isComplete(db, f));
  const passes = (r: Row) => (f: Filter) => matches(db, r, f, titles);
  const filtered = !filters.length ? db.rows : db.rows.filter((r) => (config.match === "any" ? filters.some(passes(r)) : filters.every(passes(r))));
  return sortRows(db, filtered, config.sorts ?? [], titles);
}

/** Clé du groupe unique d'une vue qui n'est pas groupée. Impossible à saisir : une colonne de texte peut contenir « * ». */
export const UNGROUPED = "\u0000tout";

export interface Group {
  key: string; // id du choix, "true"/"false", ou "" pour « Aucun »
  label: string;
  color?: string;
  rows: Row[];
}

/** Groupes d'une vue. Une sélection donne ses choix (même vides), une date un groupe par mois, le reste un groupe par valeur. */
export function groupRows(db: Database, rows: Row[], propertyId: string | null | undefined, titles?: Map<string, string>): Group[] {
  const prop = db.properties.find((p) => p.id === propertyId);
  if (!prop) return [{ key: UNGROUPED, label: "", rows }];
  if (!groupable(db).includes(prop)) return groupByValue(db, rows, prop, titles);
  if (prop.type === "checkbox") {
    return [
      { key: "true", label: t("Coché"), rows: rows.filter((r) => r.values[prop.id] === true) },
      { key: "false", label: t("Non coché"), rows: rows.filter((r) => r.values[prop.id] !== true) },
    ];
  }
  const choices = prop.options.choices ?? [];
  const groups: Group[] = [
    { key: "", label: t("Sans {0}", prop.name.toLowerCase()), rows: [] },
    ...choices.map((c) => ({ key: c.id, label: c.name, color: c.color, rows: [] as Row[] })),
  ];
  const byKey = new Map(groups.map((g) => [g.key, g]));
  for (const r of rows) {
    const raw = r.values[prop.id];
    const keys = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : [""];
    const valid = keys.filter((k) => byKey.has(k));
    for (const k of valid.length ? valid : [""]) byKey.get(k)!.rows.push(r);
  }
  return groups;
}

/** Un groupe par valeur présente, ou par mois pour une date. Les lignes sans valeur ferment la marche. */
function groupByValue(db: Database, rows: Row[], prop: Property, titles?: Map<string, string>): Group[] {
  const date = valueType(db, prop, titles) === "date";
  const month = new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric" });
  const byKey = new Map<string, Group>();
  for (const r of rows) {
    const v = scalar(db, r, prop, titles);
    // Une formule peut rendre une date sur une ligne et du texte sur une autre : chaque valeur est vérifiée.
    const day = date && typeof v === "string" && DATE_RE.test(v.slice(0, 10)) ? new Date(`${v.slice(0, 7)}-01T00:00:00`) : null;
    const inMonth = day && !Number.isNaN(day.getTime());
    const key = v === null || v === "" ? "" : inMonth ? String(v).slice(0, 7) : typeof v === "string" ? v : formatScalar(prop, v);
    let g = byKey.get(key);
    if (!g) {
      const label = !key ? t("Sans {0}", prop.name.toLowerCase()) : inMonth ? month.format(day) : key;
      byKey.set(key, (g = { key, label, rows: [] }));
    }
    g.rows.push(r);
  }
  return [...byKey.values()].sort((a, b) => Number(!a.key) - Number(!b.key) || a.key.localeCompare(b.key, "fr", { numeric: true, sensitivity: "base" }));
}

/** Range les groupes dans l'ordre choisi ; ceux que l'ordre ne connaît pas (option récente) restent à la fin. */
export function orderGroups(groups: Group[], order: string[] | undefined): Group[] {
  if (!order?.length) return groups;
  const rank = (g: Group) => {
    const i = order.indexOf(g.key);
    return i < 0 ? order.length : i;
  };
  return [...groups].sort((a, b) => rank(a) - rank(b));
}

/** Déplace `key` juste avant ou juste après `target`. */
export function moveKey(keys: string[], key: string, target: string, after: boolean): string[] {
  if (key === target || !keys.includes(key) || !keys.includes(target)) return keys;
  const next = keys.filter((k) => k !== key);
  next.splice(next.indexOf(target) + (after ? 1 : 0), 0, key);
  return next;
}

/** Les propriétés qui peuvent servir à grouper (kanban). */
export const groupable = (db: Database) => db.properties.filter((p) => ["select", "multi_select", "checkbox"].includes(p.type));

/** Les propriétés qui peuvent découper un tableau, une liste ou un diagramme : un groupe par nombre ou par adresse ne dirait rien. */
export const splittable = (db: Database, titles?: Map<string, string>) => db.properties.filter((p) => p.type !== "url" && p.type !== "file" && valueType(db, p, titles) !== "number");

/**
 * Nouvelles positions pour mettre `id` juste avant ou juste après `target`. Une seule écriture tant
 * qu'il reste de la place entre les voisins ; sinon tout est renuméroté.
 */
export function placeBeside<T extends { id: string; position: number }>(items: T[], id: string, target: string, after: boolean): { id: string; position: number }[] {
  const keys = moveKey(items.map((x) => x.id), id, target, after);
  if (keys.every((k, i) => k === items[i].id)) return [];
  const at = keys.indexOf(id);
  const pos = (k: string | undefined) => items.find((x) => x.id === k)?.position;
  const [prev, next] = [pos(keys[at - 1]), pos(keys[at + 1])];
  const position = prev === undefined ? next! - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
  if ((prev === undefined || prev < position) && (next === undefined || position < next)) return [{ id, position }];
  return keys.map((k, i) => ({ id: k, position: i + 1 }));
}

/** Cellule CSV : entre guillemets si elle contient le séparateur, un guillemet ou un retour à la ligne. */
const csvCell = (s: string) => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * CSV d'une vue (lignes filtrées et triées, colonnes visibles), lisible par Excel et LibreOffice en français :
 * séparateur « ; », virgule décimale, dates ISO, BOM UTF-8 pour les accents.
 */
/** Valeur d'une cellule en texte, pour un fichier. */
export function cellText(db: Database, row: Row, prop: Property, titles?: Map<string, string>): string {
  const v = scalar(db, row, prop, titles);
  if (v === null) return "";
  if (typeof v === "number") return String(v).replace(".", ",");
  if (typeof v === "boolean") return v ? t("Oui") : t("Non");
  return String(v);
}

export function toCsv(db: Database, rows: Row[], props: Property[], titles?: Map<string, string>): string {
  const head = [t("Nom"), ...props.map((p) => p.name)];
  const lines = rows.map((row) => [
    displayTitle(row.page),
    ...props.map((p) => cellText(db, row, p, titles)),
  ]);
  return "\uFEFF" + [head, ...lines].map((l) => l.map(csvCell).join(";")).join("\r\n") + "\r\n";
}

/** Recherche rapide : garde les lignes dont le nom ou une valeur contient tous les mots (sans souci d'accents). */
/** Texte de chaque ligne où chercher : à garder d'une frappe à l'autre. */
export function searchIndex(db: Database, rows: Row[], titles?: Map<string, string>): string[] {
  return rows.map((row) => fold([displayTitle(row.page), ...db.properties.map((p) => String(scalar(db, row, p, titles) ?? ""))].join(" ")));
}

export function searchRows(db: Database, rows: Row[], query: string, titles?: Map<string, string>, index?: string[]): Row[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  const texts = index ?? searchIndex(db, rows, titles);
  return rows.filter((_, i) => words.every((w) => texts[i].includes(w)));
}
