import { save } from "@tauri-apps/plugin-dialog";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import type { Database, DbView, PageMeta, Property, PropertyType, Row, ViewConfig, ViewType } from "../../api/types";
import { inActivePane, useApp } from "../../stores/app";
import { useToday } from "../../stores/background";
import { instantiate } from "../../stores/templates";
import { isOpen } from "../../stores/locks";
import { LockScreen } from "../lock/Lock";
import { displayTitle } from "../../stores/tree";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon, type IconName } from "../common/Icon";
import { askText } from "../common/prompt";
import { openRowTemplates } from "../common/TemplatePicker";
import { flushAll } from "../editor/autosave";
import { databaseChanged, onDatabaseChange } from "./embedded";
import { historyOf, isTyping, type Change } from "./history";
import { renameRefs } from "./formula";
import { applyView, findProperty, groupable, placeBeside, searchIndex, searchRows, TITLE, toCsv, TYPE_LABELS } from "./logic";
import { planPaste, rowByTitle } from "./paste";
import { CHART_LABELS, chartKind } from "./chart";
import { ChartView } from "./ChartView";
import { defaultRollup, reverseEdits } from "./links";
import { TimelineView } from "./TimelineView";
import { Toolbar } from "./Toolbar";

const safeFileName = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "base";
import { BoardView, CalendarView, GalleryView, ListView, TableView, type ViewProps } from "./Views";
import { plural, t as tl } from "../../i18n";

const VIEW_LABELS: Record<ViewType, string> = {
  table: tl("Tableau"),
  board: "Kanban",
  list: tl("Liste"),
  gallery: tl("Galerie"),
  calendar: tl("Calendrier"),
  timeline: tl("Chronologie"),
  chart: tl("Diagramme"),
};

const VIEW_ICONS: Record<ViewType, IconName> = { table: "table", board: "board", list: "list", gallery: "gallery", calendar: "calendar", timeline: "timeline", chart: "chartBar" };

/** Vues proposées par « + ». Le camembert est un diagramme : on passe de l'un à l'autre dans la barre d'outils. */
const NEW_VIEWS: { type: ViewType; label: string; icon: IconName; config?: ViewConfig }[] = [
  ...(Object.keys(VIEW_LABELS) as ViewType[]).map((type) => ({ type, label: VIEW_LABELS[type], icon: VIEW_ICONS[type] })),
  { type: "chart", label: CHART_LABELS.pie, icon: "chartPie", config: { chart: "pie" } },
];
const PIE = NEW_VIEWS[NEW_VIEWS.length - 1];

/** Base affichée dans une autre page : la vue choisie est gardée par le bloc. */
export interface Embedded {
  viewId: string | null;
  onView: (id: string) => void;
}

/** Contenu d'une page « base de données » : onglets de vues, barre d'outils, vue active. */
export function DatabaseView(props: { pageId: string; embedded?: Embedded }) {
  // Dans une page aussi, une base verrouillée demande son mot de passe.
  const page = useApp((s) => s.pages.find((p) => p.id === props.pageId));
  const open = useApp((s) => !page || isOpen(page, s.unlocked));
  return open ? <OpenDatabase {...props} /> : <LockScreen page={page!} />;
}

function OpenDatabase({ pageId, embedded }: { pageId: string; embedded?: Embedded }) {
  const { pages, upsertPage, refreshPages, fail } = useApp();
  const [db, setDb] = useState<Database | null>(null);
  const [activeId, setActiveId] = useState<string | null>(() => (embedded ? embedded.viewId : localStorage.getItem(`carnet.view.${pageId}`)));
  const root = useRef<HTMLDivElement>(null);
  const [viewMenu, setViewMenu] = useState<{ x: number; y: number; view?: DbView; types?: boolean } | null>(null);
  const [query, setQuery] = useState("");
  const [newProperty, setNewProperty] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  /** Dernière ligne nommée sur place : on peut taper plus vite que `nameInPlace` ne regarde. */
  const named = useRef<string | null>(null);

  const reload = useCallback(() => api.dbGet(pageId).then(setDb).catch(fail), [pageId, fail]);
  useEffect(() => void reload(), [reload]);
  useEffect(() => onDatabaseChange(pageId, reload), [pageId, reload]);
  // Une base liée change (autre bloc de la page, calendrier…) : ses fiches comptent dans les calculs d'ici.
  const sources = db?.linked?.map((d) => d.page.id).join() ?? "";
  useEffect(() => {
    const offs = sources.split(",").filter(Boolean).map((id) => onDatabaseChange(id, reload));
    return () => offs.forEach((off) => off());
  }, [sources, reload]);
  // Annuler dans la page peut changer la vue gardée par le bloc.
  const kept = embedded?.viewId;
  useEffect(() => void (kept !== undefined && setActiveId(kept)), [kept]);

  const history = historyOf(pageId);
  const inPage = !!embedded;
  /** Annule ou rétablit, puis relit tout : le changement peut toucher lignes, propriétés ou vues. */
  const step = useCallback(
    async (action: () => Promise<boolean>) => {
      try {
        if (!(await action())) return;
      } catch (e) {
        fail(e);
      }
      await refreshPages().catch(fail);
      await reload();
      databaseChanged(pageId, reload);
    },
    [fail, refreshPages, reload, pageId],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (k !== "z" && k !== "y") || e.defaultPrevented) return;
      // Dans un champ, Ctrl Z annule la frappe. Une fenêtre ouverte passe avant la base.
      if (isTyping(e.target) || document.querySelector(".modal") || !inActivePane(root.current)) return;
      // Dans une page, seule la base où se trouve le clavier répond.
      if (inPage && !root.current?.closest(".db-block")?.contains(e.target as Node)) return;
      e.preventDefault();
      void step(k === "y" || e.shiftKey ? history.redo : history.undo);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [history, step, inPage]);

  // Les titres des lignes suivent les renommages faits ailleurs (page ouverte, barre latérale).
  const titles = useMemo(() => new Map(pages.map((p) => [p.id, displayTitle(p)])), [pages]);
  const liveDb = useMemo(() => {
    if (!db) return null;
    const byId = new Map(pages.map((p) => [p.id, p]));
    return {
      ...db,
      // Titre changé à l'instant : il n'est pas encore dans le coffre, mais déjà ici.
      page: byId.get(db.page.id) ?? db.page,
      rows: db.rows
        .map((r) => ({ ...r, page: byId.get(r.page.id) ?? r.page }))
        .filter((r) => r.page.trashedAt === null),
    };
  }, [db, pages]);

  // Le champ de recherche répond tout de suite, le tableau suit.
  const wanted = useDeferredValue(query);
  const searching = !!wanted.trim();
  const view = liveDb && (liveDb.views.find((v) => v.id === activeId) ?? liveDb.views[0]);
  const config = view?.config;
  const today = useToday();
  // `today` : un filtre « cette semaine » se recalcule quand le jour change.
  const viewRows = useMemo(() => (liveDb && config ? applyView(liveDb, config, titles) : []), [liveDb, config, titles, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const index = useMemo(() => (liveDb && searching ? searchIndex(liveDb, viewRows, titles) : undefined), [liveDb, viewRows, titles, searching]);
  const rows = useMemo(() => (liveDb && index ? searchRows(liveDb, viewRows, wanted, titles, index) : viewRows), [liveDb, viewRows, wanted, titles, index]);

  if (!liveDb || !view) return <div className="editor loading" />;
  const setActive = (id: string) => {
    setActiveId(id);
    if (embedded) embedded.onView(id);
    else localStorage.setItem(`carnet.view.${pageId}`, id);
  };

  const update = (f: (d: Database) => Database) => setDb((d) => d && f(d));
  /** Fait un changement déjà affiché, et le note pour Ctrl Z. S'il échoue, on relit la base. */
  const commit = async (action: Promise<unknown>, change: Change) => {
    try {
      await action;
      history.record(change);
      databaseChanged(pageId, reload);
      return true;
    } catch (e) {
      fail(e);
      void reload();
      return false;
    }
  };

  /** Message avec un bouton « Annuler », tant que ce changement est le dernier. */
  const offerUndo = (text: string, change: Change) =>
    useApp.getState().toast(text, "info", { label: tl("Annuler"), run: () => void step(() => history.undoIfLast(change)) });

  const saveConfig = (config: ViewConfig) => {
    const { id, name, type, config: old } = view;
    update((d) => ({ ...d, views: d.views.map((v) => (v.id === id ? { ...v, config } : v)) }));
    const redo = () => api.dbUpdateView(id, name, type, config);
    // La frappe dans un filtre ne fait qu'une étape ; deux colonnes déplacées en font deux.
    const typing = JSON.stringify({ ...old, filters: 0 }) === JSON.stringify({ ...config, filters: 0 }) && old.filters?.length === config.filters?.length;
    void commit(redo(), { key: typing ? `filtres:${id}` : undefined, undo: () => api.dbUpdateView(id, name, type, old), redo });
  };

  const valuesOf = (propertyId: string) => Object.fromEntries(liveDb.rows.filter((r) => r.values[propertyId] !== undefined).map((r) => [r.page.id, r.values[propertyId]]));

  /** Fiches choisies dans une colonne inverse : c'est la relation de l'autre base qui change. */
  const setReverse = (prop: Property, wanted: Record<string, unknown>) => {
    const ids = Object.fromEntries(Object.entries(wanted).map(([row, v]) => [row, Array.isArray(v) ? v.map(String) : []]));
    const { next, old } = reverseEdits(liveDb, prop, ids);
    const relation = prop.options.propertyId!;
    if (!Object.keys(next).length) return;
    const write = (values: Record<string, unknown>) => async () => {
      await api.dbSetValues(relation, values);
      await reload();
      databaseChanged(prop.options.databaseId!, reload);
    };
    void commit(write(next)(), { undo: write(old), redo: write(next) });
  };

  const setRowValues = (row: Row, wanted: Record<string, unknown>) => {
    const old = Object.fromEntries(Object.keys(wanted).map((p) => [p, row.values[p] ?? null]));
    if (JSON.stringify(old) === JSON.stringify(wanted)) return;
    update((d) => ({ ...d, rows: d.rows.map((r) => (r.page.id === row.page.id ? { ...r, values: { ...r.values, ...wanted } } : r)) }));
    const write = (values: Record<string, unknown>) => async () => {
      for (const [p, v] of Object.entries(values)) await api.dbSetValue(row.page.id, p, v);
    };
    void commit(write(wanted)(), { undo: write(old), redo: write(wanted) });
  };

  const setValues = (prop: Property, wanted: Record<string, unknown>) => {
    if (prop.type === "reverse") return setReverse(prop, wanted);
    const old: Record<string, unknown> = {};
    const next: Record<string, unknown> = {};
    for (const r of liveDb.rows) {
      const id = r.page.id;
      if (!(id in wanted) || JSON.stringify(wanted[id] ?? null) === JSON.stringify(r.values[prop.id] ?? null)) continue;
      old[id] = r.values[prop.id] ?? null;
      next[id] = wanted[id] ?? null;
    }
    if (!Object.keys(next).length) return;
    update((d) => ({ ...d, rows: d.rows.map((r) => (r.page.id in next ? { ...r, values: { ...r.values, [prop.id]: next[r.page.id] ?? undefined } } : r)) }));
    const redo = () => api.dbSetValues(prop.id, next);
    void commit(redo(), { undo: () => api.dbSetValues(prop.id, old), redo });
  };

  const saveProperty = (p: Property, undoText?: string) => {
    const old = liveDb.properties.find((x) => x.id === p.id);
    if (!old) return;
    // Un nom changé suit dans les formules qui l'utilisent.
    const formulas =
      old.name === p.name
        ? []
        : liveDb.properties
            .filter((x) => x.type === "formula" && x.id !== p.id)
            .map((x) => ({ ...x, options: { ...x.options, expression: renameRefs(x.options.expression ?? "", (n) => findProperty(liveDb, n)?.id === p.id, p.name) } }))
            .filter((x) => x.options.expression !== (liveDb.properties.find((y) => y.id === x.id)?.options.expression ?? ""));
    const after = [p, ...formulas];
    const before = after.map((x) => liveDb.properties.find((y) => y.id === x.id)!);
    update((d) => ({ ...d, properties: d.properties.map((x) => after.find((y) => y.id === x.id) ?? x) }));
    const write = (list: Property[]) => Promise.all(list.map((x) => api.dbUpdateProperty(x.id, x.name, x.type, x.options)));
    const retyped = old.type !== p.type;
    // Changer de type efface les valeurs : elles sont gardées pour pouvoir revenir en arrière.
    const values = retyped ? valuesOf(p.id) : {};
    const change: Change = {
      undo: async () => {
        await write(before);
        if (retyped) await api.dbRestoreProperty(old, values);
      },
      redo: () => write(after),
    };
    void commit(write(after), change).then((ok) => {
      if (ok && (retyped || p.type === "rollup" || p.type === "relation")) void reload();
      if (ok && undoText) offerUndo(undoText, change);
    });
  };

  const deleteProperty = (id: string) => {
    const p = liveDb.properties.find((x) => x.id === id);
    if (!p) return;
    const values = valuesOf(id);
    update((d) => ({ ...d, properties: d.properties.filter((x) => x.id !== id) }));
    const redo = () => api.dbDeleteProperty(id);
    void commit(redo(), { undo: () => api.dbRestoreProperty(p, values), redo });
  };

  /** Déplace une colonne ou une vue : seules les positions changent. */
  const move = <T extends { id: string; position: number }>(items: T[], id: string, target: string, after: boolean, write: (id: string, position: number) => Promise<unknown>, show: (moved: T[]) => (d: Database) => Database) => {
    const next = placeBeside(items, id, target, after);
    if (!next.length) return;
    const old = next.map((n) => ({ id: n.id, position: items.find((x) => x.id === n.id)!.position }));
    const place = (list: { id: string; position: number }[]) => Promise.all(list.map((x) => write(x.id, x.position)));
    update(show(items.map((x) => ({ ...x, position: next.find((n) => n.id === x.id)?.position ?? x.position })).sort((a, b) => a.position - b.position)));
    void commit(place(next), { undo: () => place(old), redo: () => place(next) });
  };
  const moveView = (id: string, target: string, after: boolean) => move(liveDb.views, id, target, after, api.dbMoveView, (views) => (d) => ({ ...d, views }));

  const each = async (ids: string[], f: (id: string) => Promise<unknown>) => {
    for (const id of ids) await f(id);
  };

  const trashRows = async (rows: Row[]) => {
    const ids = rows.map((r) => r.page.id);
    const change: Change = { undo: () => each(ids, api.pageRestore), redo: () => each(ids, api.pageTrash) };
    const ok = await commit(change.redo(), change);
    await refreshPages();
    if (ok) offerUndo(plural(ids.length, "{0} ligne mise à la corbeille", "{0} lignes mises à la corbeille"), change);
  };

  /** Montre la nouvelle ligne avec un champ pour son nom. Faux si la vue ne l'affiche pas (filtre, groupe replié…). */
  const nameInPlace = async (row: Row): Promise<boolean> => {
    if (view.type === "calendar" || view.type === "chart" || query.trim() || !applyView({ ...liveDb, rows: [row] }, view.config, titles).length) return false;
    setNaming(row.page.id);
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 16));
      if (root.current?.querySelector(".naming") || named.current === row.page.id) return true;
      // Grande base : les dernières lignes n'existent que près de l'écran.
      if (i === 3) [...(root.current?.querySelectorAll(".db-add-row") ?? [])].at(-1)?.scrollIntoView({ block: "center" });
    }
    setNaming(null);
    return false;
  };

  const addRow = async (values: Record<string, unknown> = {}) => {
    try {
      const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined));
      const row = await api.dbAddRow(pageId, "", clean);
      const id = row.page.id;
      upsertPage(row.page);
      update((d) => ({ ...d, rows: [...d.rows, row] }));
      history.record({ undo: () => api.pageTrash(id), redo: () => api.pageRestore(id) });
      if (await nameInPlace(row)) return databaseChanged(pageId, reload);
      const title = await askText({ title: tl("Nouvelle ligne"), label: tl("Nom"), confirmLabel: tl("Créer") });
      if (title?.trim()) upsertPage(await api.pageRename(id, title.trim()));
      databaseChanged(pageId, reload);
    } catch (e) {
      fail(e);
    }
  };

  /** Garde une copie de la fiche comme modèle. La fiche ne change pas. */
  const saveTemplate = async (row: Row) => {
    try {
      await flushAll();
      const { id } = await api.pageFromTemplate(row.page.id, pageId, row.page.title);
      await api.pageSetTemplate(id, true);
      await refreshPages();
      await reload();
      databaseChanged(pageId, reload);
      useApp.getState().toast(tl("Modèle gardé : choisis-le avec la flèche à côté de « Nouvelle ligne »"));
    } catch (e) {
      fail(e);
    }
  };

  /** Nouvelle fiche, copie d'un modèle : contenu, colonnes, icône. Il ne reste qu'à la nommer. */
  const addFromTemplate = async (template: PageMeta) => {
    try {
      const page = await instantiate(template, pageId);
      history.record({ undo: () => api.pageTrash(page.id), redo: () => api.pageRestore(page.id) });
      await refreshPages();
      const fresh = await api.dbGet(pageId);
      setDb(fresh);
      databaseChanged(pageId, reload);
      const row = fresh.rows.find((r) => r.page.id === page.id);
      if (row && !(await nameInPlace(row))) useApp.getState().openPage(page.id);
    } catch (e) {
      fail(e);
    }
  };

  /** Seconde date pour la chronologie, juste après celle du début. */
  const addEnd = async () => {
    try {
      let name = tl("Fin");
      for (let i = 2; findProperty(liveDb, name); i++) name = `${tl("Fin")} ${i}`;
      const p = await api.dbAddProperty(pageId, name, "date");
      update((d) => ({ ...d, properties: [...d.properties, p] }));
      history.record({ undo: () => api.dbDeleteProperty(p.id), redo: () => api.dbRestoreProperty(p, {}) });
      saveConfig({ ...view.config, endProperty: p.id });
    } catch (e) {
      fail(e);
    }
  };

  const onNamed = (title: string) => {
    const id = naming;
    named.current = id;
    setNaming(null);
    if (id && title.trim()) void api.pageRename(id, title.trim()).then(upsertPage).catch(fail);
  };

  /** Colle des cellules d'un tableur. Tout se défait en une fois. */
  const pasteCells = async (rowId: string, column: string, cells: string[][], order: string[]) => {
    const columns = [null, ...props.visible];
    const at = { row: order.indexOf(rowId), column: columns.findIndex((p) => (p ? p.id === column : column === TITLE)) };
    if (at.row < 0 || at.column < 0) return;
    const plan = planPaste(columns, order, at, cells, rowByTitle(pages));
    const known = plan.properties.map((p) => liveDb.properties.find((x) => x.id === p.id)!);
    const row = (id: string) => liveDb.rows.find((r) => r.page.id === id);
    const old = Object.fromEntries(Object.entries(plan.values).map(([p, v]) => [p, Object.fromEntries(Object.keys(v).map((id) => [id, row(id)?.values[p] ?? null]))]));
    const oldTitles = Object.fromEntries(Object.keys(plan.titles).map((id) => [id, row(id)?.page.title ?? ""]));
    const write = async (properties: Property[], values: Record<string, Record<string, unknown>>, names: Record<string, string>) => {
      for (const p of properties) await api.dbUpdateProperty(p.id, p.name, p.type, p.options);
      for (const [p, v] of Object.entries(values)) await api.dbSetValues(p, v);
      for (const [id, name] of Object.entries(names)) await api.pageRename(id, name);
    };
    const added: string[] = [];
    const change: Change = {
      undo: async () => {
        await each(added, api.pageTrash);
        await write([], old, oldTitles);
        await write(known, {}, {});
      },
      redo: async () => {
        await write(plan.properties, plan.values, plan.titles);
        await each(added, api.pageRestore);
      },
    };
    const first = async () => {
      await write(plan.properties, plan.values, plan.titles);
      for (const r of plan.rows) added.push((await api.dbAddRow(pageId, r.title, r.values)).page.id);
    };
    const ok = await commit(first(), change);
    await refreshPages();
    await reload();
    if (!ok) return;
    const skipped = plan.skipped ? ` · ${plural(plan.skipped, "{0} ignorée : elle ne convient pas à sa colonne", "{0} ignorées : elles ne conviennent pas à leur colonne")}` : "";
    offerUndo(plural(plan.filled, "{0} cellule collée", "{0} cellules collées") + skipped, change);
  };

  const duplicateRow = async (row: Row) => {
    try {
      await flushAll();
      const { id } = await api.pageDuplicate(row.page.id);
      history.record({ undo: () => api.pageTrash(id), redo: () => api.pageRestore(id) });
      await refreshPages();
      await reload();
      databaseChanged(pageId, reload);
    } catch (e) {
      fail(e);
    }
  };

  const renameRow = async (row: Row, title: string) => {
    const { id, title: old } = row.page;
    const redo = () => api.pageRename(id, title).then(upsertPage);
    await commit(redo(), { undo: () => api.pageRename(id, old), redo });
  };

  const props: ViewProps = {
    db: liveDb,
    view,
    rows,
    titles,
    visible: liveDb.properties.filter((p) => !(view.config.hidden ?? []).includes(p.id)),
    setValue: (row: Row, prop: Property, value: unknown) => setValues(prop, { [row.page.id]: value }),
    setValues,
    trashRows,
    duplicateRow: (row) => void duplicateRow(row),
    saveConfig,
    saveProperty,
    deleteProperty,
    newProperty,
    onPropertyOpened: () => setNewProperty(null),
    addProperty: async (type: PropertyType) => {
      try {
        // Nom unique : c'est lui que les formules citent.
        let name = TYPE_LABELS[type];
        for (let i = 2; findProperty(liveDb, name); i++) name = `${TYPE_LABELS[type]} ${i}`;
        const p = await api.dbAddProperty(pageId, name, type, type === "rollup" ? defaultRollup(liveDb) : {});
        setNewProperty(p.id);
        update((d) => ({ ...d, properties: [...d.properties, p] }));
        history.record({ undo: () => api.dbDeleteProperty(p.id), redo: () => api.dbRestoreProperty(p, {}) });
        if (type === "rollup") void reload();
        databaseChanged(pageId, reload);
      } catch (e) {
        fail(e);
      }
    },
    setRowValues,
    saveTemplate: (row) => void saveTemplate(row),
    moveProperty: (id, target, after) => move(liveDb.properties, id, target, after, api.dbMoveProperty, (properties) => (d) => ({ ...d, properties })),
    addRow,
    renameRow: (row, title) => void renameRow(row, title),
    naming,
    onNamed,
    pasteCells: (rowId, column, cells, order) => void pasteCells(rowId, column, cells, order),
  };

  /** Lignes et colonnes de la vue telles qu'affichées, pour un tableur. */
  const exportView = async (v: DbView, excel: boolean) => {
    const dest = await save({
      title: excel ? tl("Exporter en Excel") : tl("Exporter en CSV"),
      defaultPath: `${safeFileName(`${displayTitle(liveDb.page)} - ${v.name}`)}.${excel ? "xlsx" : "csv"}`,
      filters: [excel ? { name: tl("Classeur Excel"), extensions: ["xlsx"] } : { name: "CSV (tableur)", extensions: ["csv"] }],
    });
    if (!dest) return;
    try {
      const visible = liveDb.properties.filter((p) => !(v.config.hidden ?? []).includes(p.id));
      const rows = searchRows(liveDb, applyView(liveDb, v.config, titles), v.id === view.id ? query : "", titles);
      if (excel) await api.zipWrite(dest, (await import("../office/xlsx")).databaseXlsx(liveDb, rows, visible, titles));
      else await api.exportWrite(dest, toCsv(liveDb, rows, visible, titles));
      useApp.getState().toast(plural(rows.length, excel ? "{0} ligne exportée en Excel" : "{0} ligne exportée en CSV", excel ? "{0} lignes exportées en Excel" : "{0} lignes exportées en CSV"));
    } catch (e) {
      fail(e);
    }
  };

  /** Vue enregistrée puis affichée ; Ctrl Z la retire. */
  const insertView = async (name: string, type: ViewType, config: ViewConfig) => {
    try {
      const v = await api.dbAddView(pageId, name, type, config);
      update((d) => ({ ...d, views: [...d.views, v] }));
      history.record({ undo: () => api.dbDeleteView(v.id), redo: () => api.dbRestoreView(v) });
      setActive(v.id);
      databaseChanged(pageId, reload);
    } catch (e) {
      fail(e);
    }
  };

  /** Ce qu'il faut à une sorte de vue pour montrer quelque chose dès le départ. */
  const ready = (type: ViewType, c: ViewConfig): ViewConfig => ({
    ...c,
    ...(type === "board" && !groupable(liveDb).some((p) => p.id === c.groupBy) && { groupBy: groupable(liveDb)[0]?.id ?? null }),
    ...((type === "calendar" || type === "timeline") && !c.dateProperty && { dateProperty: liveDb.properties.find((p) => p.type === "date")?.id ?? null }),
    ...(type === "timeline" && c.endProperty === undefined && { endProperty: liveDb.properties.filter((p) => p.type === "date" && p.id !== c.dateProperty)[c.dateProperty ? 0 : 1]?.id ?? null }),
  });

  /** Même vue sous une autre forme : filtres, tris et colonnes cachées restent. */
  const convertView = (v: DbView, { type, label, config }: (typeof NEW_VIEWS)[number]) => {
    // Un nom jamais changé suit la forme de la vue.
    const name = NEW_VIEWS.some((x) => x.label === v.name) ? label : v.name;
    const next = { ...v, name, type, config: ready(type, { ...v.config, ...(type === "chart" && { chart: config?.chart ?? "bar" }) }) };
    const write = (x: DbView) => api.dbUpdateView(x.id, x.name, x.type, x.config);
    update((d) => ({ ...d, views: d.views.map((x) => (x.id === v.id ? next : x)) }));
    void commit(write(next), { undo: () => write(v), redo: () => write(next) });
  };
  const isForm = (v: DbView, form: (typeof NEW_VIEWS)[number]) => v.type === form.type && (v.type !== "chart" || chartKind(v.config) === (form.config?.chart ?? "bar"));

  const menuItems = ({ view: v, types, x, y }: NonNullable<typeof viewMenu>): MenuItem[] => {
    if (!v) return NEW_VIEWS.map((n) => ({ icon: n.icon, label: tl("Vue {0}", n.label), onClick: () => void insertView(n.label, n.type, ready(n.type, n.config ?? {})) }));
    if (types) return NEW_VIEWS.filter((n) => !isForm(v, n)).map((n) => ({ icon: n.icon, label: n.label, onClick: () => convertView(v, n) }));
    const at = liveDb.views.findIndex((o) => o.id === v.id);
    return [
      { icon: "refresh", label: tl("Changer de forme…"), onClick: () => setViewMenu({ x, y, view: v, types: true }) },
      { icon: "copy", label: tl("Dupliquer la vue"), onClick: () => void insertView(tl("{0} (copie)", v.name), v.type, v.config) },
      ...(at > 0 ? [{ icon: "arrowLeft" as const, label: tl("Vers la gauche"), onClick: () => moveView(v.id, liveDb.views[at - 1].id, false) }] : []),
      ...(at < liveDb.views.length - 1 ? [{ icon: "arrowRight" as const, label: tl("Vers la droite"), onClick: () => moveView(v.id, liveDb.views[at + 1].id, true) }] : []),
      {
        icon: "rename",
        label: tl("Renommer la vue"),
        onClick: async () => {
          const name = await askText({ title: tl("Renommer la vue"), initial: v.name });
          if (!name?.trim()) return;
          update((d) => ({ ...d, views: d.views.map((x) => (x.id === v.id ? { ...x, name } : x)) }));
          const redo = () => api.dbUpdateView(v.id, name, v.type, v.config);
          void commit(redo(), { undo: () => api.dbUpdateView(v.id, v.name, v.type, v.config), redo });
        },
      },
      { icon: "upload", label: tl("Exporter la vue en Excel…"), onClick: () => void exportView(v, true) },
      { icon: "upload", label: tl("Exporter la vue en CSV…"), onClick: () => void exportView(v, false) },
      {
        icon: "trash",
        label: tl("Supprimer la vue"),
        danger: true,
        onClick: async () => {
          const redo = () => api.dbDeleteView(v.id);
          if (await commit(redo(), { undo: () => api.dbRestoreView(v), redo })) update((d) => ({ ...d, views: d.views.filter((x) => x.id !== v.id) }));
        },
      },
    ];
  };

  const View = { table: TableView, board: BoardView, list: ListView, gallery: GalleryView, calendar: CalendarView, timeline: TimelineView, chart: ChartView }[view.type];

  return (
    <div className="database" ref={root}>
      <div className="view-tabs">
        {liveDb.views.map((v) => (
          <button
            key={v.id}
            className={`view-tab${v.id === view.id ? " on" : ""}`}
            onClick={() => setActive(v.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              setViewMenu({ x: e.clientX, y: e.clientY, view: v });
            }}
            onDoubleClick={(e) => setViewMenu({ x: e.clientX, y: e.clientY, view: v })}
          >
            <Icon name={isForm(v, PIE) ? PIE.icon : VIEW_ICONS[v.type]} size={14} />
            {v.name}
          </button>
        ))}
        <button
          className="view-tab more"
          title={tl("Options de la vue « {0} »", view.name)}
          aria-label={tl("Options de la vue « {0} »", view.name)}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setViewMenu({ x: r.left, y: r.bottom + 4, view });
          }}
        >
          <Icon name="more" size={14} />
        </button>
        <button
          className="view-tab add"
          title={tl("Ajouter une vue")}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setViewMenu({ x: r.left, y: r.bottom + 4 });
          }}
        >
          +
        </button>
      </div>
      <Toolbar db={liveDb} view={view} titles={titles} onConfig={saveConfig} onChart={(kind) => convertView(view, NEW_VIEWS.find((n) => n.type === "chart" && (n.config?.chart ?? "bar") === kind)!)} onNewRow={() => addRow()} onNewEnd={() => void addEnd()} onTemplates={() => openRowTemplates(pageId, (tpl) => void addFromTemplate(tpl))} query={query} onQuery={setQuery} embedded={inPage} />
      <View key={view.id} {...props} />
      {searching && props.rows.length === 0 && (
        <p className="muted small db-empty">
          {tl("Aucune ligne ne contient «")} {query.trim()} ».{" "}
          <button className="link-btn" onClick={() => setQuery("")}>
            {tl("Effacer la recherche")}
          </button>
        </p>
      )}
      {viewMenu && <ContextMenu x={viewMenu.x} y={viewMenu.y} items={menuItems(viewMenu)} onClose={() => setViewMenu(null)} />}
    </div>
  );
}
