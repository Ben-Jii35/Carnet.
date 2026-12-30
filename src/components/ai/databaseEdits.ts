// Modifications d'une base de données demandées par l'IA : lignes, colonnes, vues. Le modèle ne voit
// que des noms et des numéros de ligne ; ici ils retrouvent leurs identifiants. L'ensemble forme une
// seule étape pour Ctrl Z.
import { api, errorMessage } from "../../api";
import type { Choice, Database, DbView, Filter, PageMeta, Property, PropertyOptions, PropertyType, Row, ViewConfig, ViewType } from "../../api/types";
import { t } from "../../i18n";
import { chartMeasures } from "../database/chart";
import { toDate, toNumber } from "../database/csv";
import { renameRefs, runFormula } from "../database/formula";
import type { Change } from "../database/history";
import { COLORS, filterOps, findProperty, groupable, isComputed, PERIODS, scalar, splittable, TITLE, TYPE_LABELS, valueType } from "../database/logic";
import { TOTAL_LABELS } from "../database/totals";
import { isObject, readNumbers, readObjects, type ApplyResult, type Fields, type Tag } from "./reply";

export type DatabaseEdit =
  | { op: "add-row"; rows: Fields[] }
  | { op: "row"; rows: number[]; fields: Fields }
  | { op: "delete-row"; rows: number[] }
  | { op: "add-column"; fields: Fields }
  | { op: "column"; name: string; fields: Fields }
  | { op: "delete-column"; name: string }
  | { op: "add-view"; fields: Fields }
  | { op: "view"; name: string; fields: Fields }
  | { op: "delete-view"; name: string };

export function readDatabaseEdit({ attrs: a, body }: Tag): DatabaseEdit | null {
  const rows = readNumbers(a.row);
  const objects = () => readObjects(body);
  const single = () => {
    const o = objects();
    return o?.length === 1 ? o[0] : null;
  };
  switch (a.op) {
    case "add-row": {
      const list = objects();
      return list && { op: "add-row", rows: list };
    }
    case "row": {
      const fields = single();
      return rows && fields && { op: "row", rows, fields };
    }
    case "delete-row":
      return rows && { op: "delete-row", rows };
    case "add-column":
    case "add-view": {
      const fields = single();
      return fields && { op: a.op, fields };
    }
    case "column":
    case "view": {
      const fields = single();
      return a.name && fields ? { op: a.op, name: a.name, fields } : null;
    }
    case "delete-column":
    case "delete-view":
      return a.name ? { op: a.op, name: a.name } : null;
    default:
      return null;
  }
}

/** Contenu d'une base à créer (`{"columns":…,"rows":…,"views":…}`) sous forme de modifications. */
export function databaseContent(v: unknown): DatabaseEdit[] | null {
  if (!isObject(v)) return null;
  const list = (key: string) => (Array.isArray(v[key]) ? (v[key] as unknown[]).filter(isObject) : []);
  const rows = list("rows");
  return [
    ...list("columns").map((fields): DatabaseEdit => ({ op: "add-column", fields })),
    ...(rows.length ? [{ op: "add-row", rows } as DatabaseEdit] : []),
    ...list("views").map((fields): DatabaseEdit => ({ op: "add-view", fields })),
  ];
}

/** L'assistant ne crée ni liens ni fichiers : ces colonnes se règlent dans la base. */
const TYPES = (Object.keys(TYPE_LABELS) as PropertyType[]).filter((x) => !["reverse", "rollup", "file"].includes(x));
const VIEWS: ViewType[] = ["table", "board", "list", "gallery", "calendar", "timeline", "chart"];
const same = (a: string, b: string) => a.trim().localeCompare(b.trim(), "fr", { sensitivity: "base" }) === 0;
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v).trim() : "");
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => str(isObject(x) ? x.name : x)) : str(v).split(",")).map((s) => s.trim()).filter(Boolean);

/** Refus expliqué à l'utilisateur (et au modèle, qui peut se corriger au message suivant). */
class Refusal extends Error {}

/**
 * Applique `edits`. `seen` est la base telle que le modèle l'a vue : une cellule que l'utilisateur
 * a changée depuis reste la sienne. `change` défait ou refait le tout.
 */
export async function applyDatabaseEdits(seen: Database, edits: DatabaseEdit[], pages: PageMeta[]): Promise<ApplyResult & { change: Change | null }> {
  const id = seen.page.id;
  let db = await api.dbGet(id);
  const titles = new Map(pages.map((p) => [p.id, p.title]));
  const done: Change[] = [];
  const problems = new Set<string>();
  let applied = 0;
  let skipped = 0;

  /** Fait un changement, et le garde pour pouvoir le défaire. */
  const run = async (change: Change) => {
    await change.redo();
    done.push(change);
  };
  const column = (name: string): Property => {
    const p = findProperty(db, name);
    if (!p) throw new Refusal(t("Colonne inconnue : {0}", name));
    return p;
  };
  /** Colonne visée par une clé d'une ligne ; `null` pour le nom de la ligne. */
  const target = (key: string): Property | null => (findProperty(db, key) ? column(key) : ["title", "titre", "nom", "name"].includes(key.trim().toLowerCase()) ? null : column(key));

  const saveProperties = async (after: Property[]) => {
    const before = after.map((p) => db.properties.find((x) => x.id === p.id)!);
    const write = async (list: Property[]) => {
      for (const p of list) await api.dbUpdateProperty(p.id, p.name, p.type, p.options);
    };
    await run({ redo: () => write(after), undo: () => write(before) });
    db = { ...db, properties: db.properties.map((p) => after.find((x) => x.id === p.id) ?? p) };
  };

  const withChoices = (p: Property, names: string[]): Property => {
    const choices = [...(p.options.choices ?? [])];
    for (const name of names) if (!choices.some((c) => same(c.name, name))) choices.push({ id: crypto.randomUUID(), name, color: COLORS[(choices.length + 1) % COLORS.length] });
    return choices.length === (p.options.choices?.length ?? 0) ? p : { ...p, options: { ...p.options, choices } };
  };

  /** Valeur enregistrée pour une valeur écrite par le modèle ; crée les choix qui manquent. */
  const toStored = async (p: Property, raw: unknown): Promise<unknown> => {
    if (raw === null || raw === undefined || raw === "" || (Array.isArray(raw) && !raw.length)) return null;
    const bad = () => new Refusal(t("Valeur illisible pour « {0} » : {1}", p.name, str(raw) || JSON.stringify(raw)));
    if (isComputed(p)) throw new Refusal(t("« {0} » est calculée : elle ne se remplit pas", p.name));
    if (p.type === "file") throw new Refusal(t("« {0} » contient des fichiers : ils s'ajoutent à la main", p.name));
    switch (p.type) {
      case "number": {
        const n = typeof raw === "number" ? raw : toNumber(str(raw).replace(/[€$%\s]/g, ""));
        if (!Number.isFinite(n) || !str(raw)) throw bad();
        return typeof raw === "string" && raw.includes("%") ? n / 100 : n;
      }
      case "checkbox": {
        if (typeof raw === "boolean") return raw;
        const m = /^(?:(oui|vrai|true|yes|x|1)|(non|faux|false|no|0))$/i.exec(str(raw));
        if (!m) throw bad();
        return !!m[1];
      }
      case "date": {
        const d = toDate(str(raw).replace(/^(\d{4}-\d{2}-\d{2})T.*$/, "$1"));
        if (!d || Number.isNaN(Date.parse(d))) throw bad();
        return d;
      }
      case "select":
      case "multi_select": {
        const names = p.type === "select" ? [str(Array.isArray(raw) ? raw[0] : raw)].filter(Boolean) : strings(raw);
        if (!names.length) throw bad();
        const full = withChoices(column(p.name), names);
        if (full !== column(p.name)) await saveProperties([full]);
        const ids = names.map((n) => full.options.choices!.find((c) => same(c.name, n))!.id);
        return p.type === "select" ? ids[0] : [...new Set(ids)];
      }
      case "relation": {
        const linked = pages.filter((x) => x.parentId === p.options.databaseId && x.trashedAt === null);
        const ids = strings(raw).map((n) => linked.find((x) => same(x.title, n))?.id);
        if (!p.options.databaseId || !ids.length || ids.some((x) => !x)) throw bad();
        return ids;
      }
      default:
        return Array.isArray(raw) ? strings(raw).join(", ") : (str(raw) || null);
    }
  };

  const setValues = async (p: Property, next: Record<string, unknown>) => {
    const old = Object.fromEntries(Object.keys(next).map((k) => [k, db.rows.find((r) => r.page.id === k)?.values[p.id] ?? null]));
    await run({ redo: () => api.dbSetValues(p.id, next), undo: () => api.dbSetValues(p.id, old) });
    db = { ...db, rows: db.rows.map((r) => (r.page.id in next ? { ...r, values: { ...r.values, [p.id]: next[r.page.id] ?? undefined } } : r)) };
  };

  /** Lignes visées encore là et ouvertes. */
  const targets = (numbers: number[]): { now: Row; was: Row }[] =>
    numbers.flatMap((n) => {
      const was = seen.rows[n - 1];
      const now = was && db.rows.find((r) => r.page.id === was.page.id);
      return now && !now.page.isLocked ? [{ now, was }] : [];
    });

  const addRow = async (fields: Fields) => {
    let title = "";
    const values: Record<string, unknown> = {};
    let failure: unknown = null;
    for (const [key, raw] of Object.entries(fields)) {
      try {
        const p = target(key);
        if (!p) title = str(raw);
        else {
          const v = await toStored(p, raw);
          if (v !== null) values[p.id] = v;
        }
      } catch (e) {
        // La ligne est ajoutée quand même, sans la cellule illisible.
        failure = e;
      }
    }
    if (failure && !title && !Object.keys(values).length) throw failure;
    const row = await api.dbAddRow(id, title, values);
    done.push({ undo: () => api.pageTrash(row.page.id), redo: () => api.pageRestore(row.page.id) });
    db = { ...db, rows: [...db.rows, row] };
    applied++;
    if (failure) throw failure;
  };

  const editRows = async (numbers: number[], fields: Fields) => {
    const rows = targets(numbers);
    if (!rows.length) throw new Refusal(t("Ligne introuvable ou verrouillée"));
    skipped += numbers.length - rows.length;
    const changed = new Set<string>();
    const refused = new Set<string>();
    let failure: unknown = null;
    for (const [key, raw] of Object.entries(fields)) {
      try {
        const p = target(key);
        // Changé par l'utilisateur pendant la réponse : sa valeur reste.
        const intact = rows.filter(({ now, was }) => (p ? JSON.stringify(now.values[p.id] ?? null) === JSON.stringify(was.values[p.id] ?? null) : now.page.title === was.page.title));
        rows.filter((r) => !intact.includes(r)).forEach((r) => refused.add(r.now.page.id));
        if (!intact.length) continue;
        if (p) {
          const v = await toStored(p, raw);
          await setValues(p, Object.fromEntries(intact.map((r) => [r.now.page.id, v])));
        } else {
          for (const { now } of intact) {
            const { id: row, title: old } = now.page;
            await run({ redo: () => api.pageRename(row, str(raw)), undo: () => api.pageRename(row, old) });
          }
        }
        intact.forEach((r) => changed.add(r.now.page.id));
      } catch (e) {
        failure = e;
      }
    }
    applied += changed.size;
    skipped += [...refused].filter((x) => !changed.has(x)).length;
    if (failure) throw failure;
  };

  const trashRows = async (numbers: number[]) => {
    const rows = targets(numbers);
    if (!rows.length) throw new Refusal(t("Ligne introuvable ou verrouillée"));
    for (const { now } of rows) {
      const row = now.page.id;
      await run({ redo: () => api.pageTrash(row), undo: () => api.pageRestore(row) });
      db = { ...db, rows: db.rows.filter((r) => r.page.id !== row) };
      applied++;
    }
    skipped += numbers.length - rows.length;
  };

  /** Type et réglages d'une colonne, à partir de ceux qu'elle a déjà. */
  const describe = (p: Property, f: Fields): Property => {
    const type = f.type === undefined ? p.type : (f.type as PropertyType);
    if (type !== p.type && !TYPES.includes(type)) throw new Refusal(t("Type de colonne inconnu : {0}", str(f.type)));
    const options: PropertyOptions = type === p.type ? { ...p.options } : {};
    if (type === "select" || type === "multi_select") {
      let choices: Choice[] = [...(p.options.choices ?? [])];
      const renamed = isObject(f.renameChoices) ? f.renameChoices : {};
      choices = choices.map((c) => {
        const to = Object.entries(renamed).find(([from]) => same(from, c.name))?.[1];
        return str(to) ? { ...c, name: str(to) } : c;
      });
      const removed = f.removeChoices === undefined ? [] : strings(f.removeChoices);
      choices = choices.filter((c) => !removed.some((n) => same(n, c.name)));
      options.choices = withChoices({ ...p, options: { choices } }, f.choices === undefined ? [] : strings(f.choices)).options.choices ?? [];
    }
    if (type === "number" || type === "formula") {
      if (f.format === "euro" || f.format === "percent" || f.format === "number") options.format = f.format;
    }
    if (type === "relation" && f.database !== undefined) {
      const base = pages.find((x) => x.kind === "database" && x.trashedAt === null && same(x.title, str(f.database)));
      if (!base) throw new Refusal(t("Base introuvable : {0}", str(f.database)));
      options.databaseId = base.id;
    }
    if (type === "formula") {
      const expression = f.formula === undefined ? options.expression : str(f.formula).replace(/^=\s*/, "");
      if (!expression) throw new Refusal(t("Formule manquante pour « {0} »", p.name));
      if (f.formula !== undefined) {
        let unknown = "";
        const r = runFormula(expression, (name) => {
          const known = findProperty(db, name) ?? (["nom", "titre", "name", "title"].includes(name.toLowerCase()) ? true : null);
          if (!known) unknown = name;
          return null;
        });
        if (unknown) throw new Refusal(t("Propriété inconnue : {0}", unknown));
        if ("error" in r) throw new Refusal(t("Formule refusée ({0}) : {1}", r.error, expression));
      }
      options.expression = expression;
    }
    return { ...p, name: str(f.name) || p.name, type, options };
  };
  const freeName = (name: string, self?: string) => {
    const other = findProperty(db, name);
    if (other && other.id !== self) throw new Refusal(t("Une colonne « {0} » existe déjà", other.name));
  };

  const addColumn = async (f: Fields) => {
    const name = str(f.name);
    if (!name) throw new Refusal(t("Colonne sans nom"));
    freeName(name);
    const wanted = describe({ id: "", databaseId: id, name, type: "text", options: {}, position: 0 }, f);
    const p = await api.dbAddProperty(id, wanted.name, wanted.type, wanted.options);
    done.push({ undo: () => api.dbDeleteProperty(p.id), redo: () => api.dbRestoreProperty(p, {}) });
    db = { ...db, properties: [...db.properties, p] };
    applied++;
  };

  const editColumn = async (name: string, f: Fields) => {
    const old = column(name);
    const next = describe(old, f);
    if (next.name !== old.name) freeName(next.name, old.id);
    // Un nom changé suit dans les formules qui l'utilisent.
    const formulas =
      next.name === old.name
        ? []
        : db.properties
            .filter((x) => x.type === "formula" && x.id !== old.id)
            .map((x) => ({ ...x, options: { ...x.options, expression: renameRefs(x.options.expression ?? "", (n) => findProperty(db, n)?.id === old.id, next.name) } }))
            .filter((x) => x.options.expression !== db.properties.find((y) => y.id === x.id)!.options.expression);
    if (next.type === old.type) {
      await saveProperties([next, ...formulas]);
    } else {
      // Changer de type efface les valeurs : elles sont gardées pour l'annulation, et converties si possible.
      const values = Object.fromEntries(db.rows.filter((r) => r.values[old.id] !== undefined).map((r) => [r.page.id, r.values[old.id]]));
      const texts = db.rows.map((r) => [r.page.id, scalar(db, r, old, titles)] as const);
      await saveProperties([next, ...formulas]);
      done.push({ undo: () => api.dbRestoreProperty(old, values), redo: async () => {} });
      db = { ...db, rows: db.rows.map((r) => ({ ...r, values: { ...r.values, [old.id]: undefined } })) };
      if (next.type !== "formula") {
        const converted: Record<string, unknown> = {};
        for (const [row, v] of texts) {
          const stored = await toStored(column(next.name), v).catch(() => null);
          if (stored !== null) converted[row] = stored;
        }
        if (Object.keys(converted).length) await setValues(column(next.name), converted);
      }
    }
    applied++;
  };

  const deleteColumn = async (name: string) => {
    const p = column(name);
    const values = Object.fromEntries(db.rows.filter((r) => r.values[p.id] !== undefined).map((r) => [r.page.id, r.values[p.id]]));
    await run({ redo: () => api.dbDeleteProperty(p.id), undo: () => api.dbRestoreProperty(p, values) });
    db = { ...db, properties: db.properties.filter((x) => x.id !== p.id) };
    applied++;
  };

  /** Réglages d'une vue : seules les clés données changent. */
  const configure = (config: ViewConfig, f: Fields, type: ViewType): ViewConfig => {
    const next = { ...config };
    const ref = (v: unknown) => target(str(v))?.id ?? TITLE;
    const items = (v: unknown) => (Array.isArray(v) ? v : isObject(v) ? [v] : []).filter(isObject);
    if ("groupBy" in f) {
      const p = f.groupBy === null ? null : column(str(f.groupBy));
      if (p && !(type === "board" ? groupable(db) : splittable(db, titles)).includes(p)) throw new Refusal(t("On ne peut pas grouper par « {0} »", p.name));
      next.groupBy = p?.id ?? null;
    }
    if (f.chart === "bar" || f.chart === "pie") next.chart = f.chart;
    if ("measure" in f) {
      const p = f.measure === null ? null : column(str(f.measure));
      if (p && !chartMeasures(db, titles).includes(p)) throw new Refusal(t("« {0} » n'est pas un nombre", p.name));
      next.measure = p?.id ?? null;
    }
    if ("date" in f) {
      const p = column(str(f.date));
      if (p.type !== "date") throw new Refusal(t("« {0} » n'est pas une date", p.name));
      next.dateProperty = p.id;
    }
    if ("end" in f) {
      const p = f.end === null ? null : column(str(f.end));
      if (p && p.type !== "date") throw new Refusal(t("« {0} » n'est pas une date", p.name));
      next.endProperty = p?.id ?? null;
    }
    if ("sorts" in f) next.sorts = items(f.sorts).map((s) => ({ propertyId: ref(s.column), direction: s.direction === "desc" ? "desc" : "asc" }));
    if ("hidden" in f) next.hidden = (Array.isArray(f.hidden) ? f.hidden : []).map((n) => column(str(n)).id);
    if (f.match === "any" || f.match === "all") next.match = f.match;
    if ("filters" in f)
      next.filters = items(f.filters).map((x): Filter => {
        const p = target(str(x.column)) ?? undefined;
        const op = filterOps(p && { ...p, type: valueType(db, p, titles) }).find((o) => o.op === x.op);
        if (!op) throw new Refusal(t("Filtre impossible sur « {0} » : {1}", str(x.column), str(x.op)));
        const filter: Filter = { propertyId: p?.id ?? TITLE, op: op.op };
        if (!op.needsValue) return filter;
        const value = str(Array.isArray(x.value) ? x.value[0] : x.value);
        const choice = p?.type === "select" || p?.type === "multi_select" ? p.options.choices?.find((c) => same(c.name, value))?.id : value;
        if (!choice || (op.op === "within" && !PERIODS.some((y) => y.id === choice))) throw new Refusal(t("Filtre impossible sur « {0} » : {1}", str(x.column), value));
        return { ...filter, value: choice };
      });
    if (isObject(f.totals)) next.totals = Object.fromEntries(Object.entries(f.totals).filter(([, k]) => str(k) in TOTAL_LABELS).map(([n, k]) => [column(n).id, str(k)]));
    return next;
  };
  const viewNamed = (name: string): DbView => {
    const v = db.views.find((x) => same(x.name, name));
    if (!v) throw new Refusal(t("Vue inconnue : {0}", name));
    return v;
  };
  const viewType = (v: unknown): ViewType => {
    if (!VIEWS.includes(v as ViewType)) throw new Refusal(t("Type de vue inconnu : {0}", str(v)));
    return v as ViewType;
  };
  /** Une vue Kanban ou Calendrier a besoin d'une colonne : la première qui convient, à défaut. */
  const complete = (type: ViewType, c: ViewConfig): ViewConfig => ({
    ...c,
    ...(type === "board" && !c.groupBy && { groupBy: groupable(db)[0]?.id ?? null }),
    ...((type === "calendar" || type === "timeline") && !c.dateProperty && { dateProperty: db.properties.find((p) => p.type === "date")?.id ?? null }),
  });

  const addView = async (f: Fields) => {
    const type = viewType(f.type ?? "table");
    const v = await api.dbAddView(id, str(f.name) || t("Nouvelle vue"), type, complete(type, configure({}, f, type)));
    done.push({ undo: () => api.dbDeleteView(v.id), redo: () => api.dbRestoreView(v) });
    db = { ...db, views: [...db.views, v] };
    applied++;
  };
  const editView = async (name: string, f: Fields) => {
    const old = viewNamed(name);
    const type = f.type === undefined ? old.type : viewType(f.type);
    const next = { ...old, name: str(f.name) || old.name, type, config: complete(type, configure(old.config, f, type)) };
    const write = (v: DbView) => api.dbUpdateView(v.id, v.name, v.type, v.config);
    await run({ redo: () => write(next), undo: () => write(old) });
    db = { ...db, views: db.views.map((v) => (v.id === old.id ? next : v)) };
    applied++;
  };
  const deleteView = async (name: string) => {
    const v = viewNamed(name);
    await run({ redo: () => api.dbDeleteView(v.id), undo: () => api.dbRestoreView(v) });
    db = { ...db, views: db.views.filter((x) => x.id !== v.id) };
    applied++;
  };

  const attempt = async (f: () => Promise<void>) => {
    try {
      await f();
    } catch (e) {
      skipped++;
      problems.add(e instanceof Refusal ? e.message : errorMessage(e));
    }
  };
  for (const e of edits) {
    switch (e.op) {
      case "add-row":
        for (const r of e.rows) await attempt(() => addRow(r));
        break;
      case "row":
        await attempt(() => editRows(e.rows, e.fields));
        break;
      case "delete-row":
        await attempt(() => trashRows(e.rows));
        break;
      case "add-column":
        await attempt(() => addColumn(e.fields));
        break;
      case "column":
        await attempt(() => editColumn(e.name, e.fields));
        break;
      case "delete-column":
        await attempt(() => deleteColumn(e.name));
        break;
      case "add-view":
        await attempt(() => addView(e.fields));
        break;
      case "view":
        await attempt(() => editView(e.name, e.fields));
        break;
      case "delete-view":
        await attempt(() => deleteView(e.name));
        break;
    }
  }
  const change: Change | null = done.length
    ? {
        undo: async () => {
          for (const c of [...done].reverse()) await c.undo();
        },
        redo: async () => {
          for (const c of done) await c.redo();
        },
      }
    : null;
  return { applied, skipped, problems: [...problems], change };
}
