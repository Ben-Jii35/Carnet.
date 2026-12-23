import { save } from "@tauri-apps/plugin-dialog";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import type { Database, DbView, Property, PropertyType, Row, ViewConfig, ViewType } from "../../api/types";
import { useApp } from "../../stores/app";
import { useToday } from "../../stores/background";
import { displayTitle } from "../../stores/tree";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import type { IconName } from "../common/Icon";
import { askText } from "../common/prompt";
import { flushAll } from "../editor/autosave";
import { databaseChanged, onDatabaseChange } from "./embedded";
import { historyOf, isTyping, type Change } from "./history";
import { renameRefs } from "./formula";
import { applyView, findProperty, groupable, searchIndex, searchRows, toCsv, TYPE_LABELS } from "./logic";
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
};

const VIEW_ICONS: Record<ViewType, IconName> = { table: "table", board: "board", list: "list", gallery: "gallery", calendar: "calendar" };

/** Base affichée dans une autre page : la vue choisie est gardée par le bloc. */
export interface Embedded {
  viewId: string | null;
  onView: (id: string) => void;
}

/** Contenu d'une page « base de données » : onglets de vues, barre d'outils, vue active. */
export function DatabaseView({ pageId, embedded }: { pageId: string; embedded?: Embedded }) {
  const { pages, upsertPage, refreshPages, fail } = useApp();
  const [db, setDb] = useState<Database | null>(null);
  const [activeId, setActiveId] = useState<string | null>(() => (embedded ? embedded.viewId : localStorage.getItem(`carnet.view.${pageId}`)));
  const root = useRef<HTMLDivElement>(null);
  const [viewMenu, setViewMenu] = useState<{ x: number; y: number; view?: DbView } | null>(null);
  const [query, setQuery] = useState("");
  const [newProperty, setNewProperty] = useState<string | null>(null);

  const reload = useCallback(() => api.dbGet(pageId).then(setDb).catch(fail), [pageId, fail]);
  useEffect(() => void reload(), [reload]);
  useEffect(() => onDatabaseChange(pageId, reload), [pageId, reload]);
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
      if (isTyping(e.target) || document.querySelector(".modal")) return;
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

  const setValues = (prop: Property, wanted: Record<string, unknown>) => {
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
      if (ok && retyped) void reload();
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

  const addRow = async (values: Record<string, unknown> = {}) => {
    try {
      const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined));
      const row = await api.dbAddRow(pageId, "", clean);
      const id = row.page.id;
      upsertPage(row.page);
      update((d) => ({ ...d, rows: [...d.rows, row] }));
      history.record({ undo: () => api.pageTrash(id), redo: () => api.pageRestore(id) });
      const title = await askText({ title: tl("Nouvelle ligne"), label: tl("Nom"), confirmLabel: tl("Créer") });
      if (title?.trim()) upsertPage(await api.pageRename(id, title.trim()));
      databaseChanged(pageId, reload);
    } catch (e) {
      fail(e);
    }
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
        const p = await api.dbAddProperty(pageId, name, type);
        setNewProperty(p.id);
        update((d) => ({ ...d, properties: [...d.properties, p] }));
        history.record({ undo: () => api.dbDeleteProperty(p.id), redo: () => api.dbRestoreProperty(p, {}) });
        databaseChanged(pageId, reload);
      } catch (e) {
        fail(e);
      }
    },
    addRow,
    renameRow: (row, title) => void renameRow(row, title),
  };

  const addView = async (type: ViewType) => {
    try {
      const config: ViewConfig = {};
      if (type === "board") config.groupBy = groupable(liveDb)[0]?.id ?? null;
      if (type === "calendar") config.dateProperty = liveDb.properties.find((p) => p.type === "date")?.id ?? null;
      const v = await api.dbAddView(pageId, VIEW_LABELS[type], type, config);
      update((d) => ({ ...d, views: [...d.views, v] }));
      history.record({ undo: () => api.dbDeleteView(v.id), redo: () => api.dbRestoreView(v) });
      setActive(v.id);
      databaseChanged(pageId, reload);
    } catch (e) {
      fail(e);
    }
  };

  /** Lignes et colonnes de la vue telles qu'affichées, en CSV pour un tableur. */
  const exportCsv = async (v: DbView) => {
    const dest = await save({
      title: tl("Exporter en CSV"),
      defaultPath: `${safeFileName(`${displayTitle(liveDb.page)} - ${v.name}`)}.csv`,
      filters: [{ name: "CSV (tableur)", extensions: ["csv"] }],
    });
    if (!dest) return;
    try {
      const visible = liveDb.properties.filter((p) => !(v.config.hidden ?? []).includes(p.id));
      const rows = searchRows(liveDb, applyView(liveDb, v.config, titles), v.id === view.id ? query : "", titles);
      await api.exportWrite(dest, toCsv(liveDb, rows, visible, titles));
      useApp.getState().toast(tl("{0} ligne{1} exportée{2} en CSV", rows.length, rows.length > 1 ? "s" : "", rows.length > 1 ? "s" : ""));
    } catch (e) {
      fail(e);
    }
  };

  const menuItems = (v?: DbView): MenuItem[] =>
    v
      ? [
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
          { icon: "upload", label: tl("Exporter la vue en CSV…"), onClick: () => void exportCsv(v) },
          {
            icon: "trash",
            label: tl("Supprimer la vue"),
            danger: true,
            onClick: async () => {
              const redo = () => api.dbDeleteView(v.id);
              if (await commit(redo(), { undo: () => api.dbRestoreView(v), redo })) update((d) => ({ ...d, views: d.views.filter((x) => x.id !== v.id) }));
            },
          },
        ]
      : (Object.keys(VIEW_LABELS) as ViewType[]).map((t) => ({ icon: VIEW_ICONS[t], label: tl("Vue {0}", VIEW_LABELS[t]), onClick: () => addView(t) }));

  const View = { table: TableView, board: BoardView, list: ListView, gallery: GalleryView, calendar: CalendarView }[view.type];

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
            {v.name}
          </button>
        ))}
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
      <Toolbar db={liveDb} view={view} onConfig={saveConfig} onNewRow={() => addRow()} query={query} onQuery={setQuery} embedded={inPage} />
      <View key={view.id} {...props} />
      {searching && props.rows.length === 0 && (
        <p className="muted small db-empty">
          {tl("Aucune ligne ne contient «")} {query.trim()} ».{" "}
          <button className="link-btn" onClick={() => setQuery("")}>
            {tl("Effacer la recherche")}
          </button>
        </p>
      )}
      {viewMenu && <ContextMenu x={viewMenu.x} y={viewMenu.y} items={menuItems(viewMenu.view)} onClose={() => setViewMenu(null)} />}
    </div>
  );
}
