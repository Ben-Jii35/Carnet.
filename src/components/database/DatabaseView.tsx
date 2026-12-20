import { save } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { Database, DbView, Property, Row, ViewConfig, ViewType } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { askText } from "../common/prompt";
import { saveValue } from "./Cells";
import { applyView, groupable, searchRows, toCsv } from "./logic";
import { Toolbar } from "./Toolbar";

const safeFileName = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "base";
import { BoardView, CalendarView, GalleryView, ListView, TableView, type ViewProps } from "./Views";

const VIEW_LABELS: Record<ViewType, string> = {
  table: "Tableau",
  board: "Kanban",
  list: "Liste",
  gallery: "Galerie",
  calendar: "Calendrier",
};

/** Contenu d'une page « base de données » : onglets de vues, barre d'outils, vue active. */
export function DatabaseView({ pageId }: { pageId: string }) {
  const { pages, upsertPage, fail } = useApp();
  const [db, setDb] = useState<Database | null>(null);
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem(`carnet.view.${pageId}`));
  const [viewMenu, setViewMenu] = useState<{ x: number; y: number; view?: DbView } | null>(null);
  const [query, setQuery] = useState("");

  const reload = useCallback(() => api.dbGet(pageId).then(setDb).catch(fail), [pageId, fail]);
  useEffect(() => void reload(), [reload]);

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

  if (!liveDb) return <div className="editor loading" />;
  const view = liveDb.views.find((v) => v.id === activeId) ?? liveDb.views[0];
  const setActive = (id: string) => {
    setActiveId(id);
    localStorage.setItem(`carnet.view.${pageId}`, id);
  };

  const saveConfig = (config: ViewConfig) => {
    setDb({ ...liveDb, views: liveDb.views.map((v) => (v.id === view.id ? { ...v, config } : v)) });
    api.dbUpdateView(view.id, view.name, view.type, config).catch(fail);
  };

  const saveProperty = (p: Property) => {
    const old = liveDb.properties.find((x) => x.id === p.id);
    setDb({ ...liveDb, properties: liveDb.properties.map((x) => (x.id === p.id ? p : x)) });
    api
      .dbUpdateProperty(p.id, p.name, p.type, p.options)
      .then(() => {
        if (old?.type !== p.type) void reload();
      })
      .catch(fail);
  };

  const addRow = async (values: Record<string, unknown> = {}) => {
    try {
      const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined));
      const row = await api.dbAddRow(pageId, "", clean);
      upsertPage(row.page);
      setDb((d) => (d ? { ...d, rows: [...d.rows, row] } : d));
      const title = await askText({ title: "Nouvelle ligne", label: "Nom", confirmLabel: "Créer" });
      if (title?.trim()) upsertPage(await api.pageRename(row.page.id, title.trim()));
    } catch (e) {
      fail(e);
    }
  };

  const props: ViewProps = {
    db: liveDb,
    view,
    rows: searchRows(liveDb, applyView(liveDb, view.config, titles), query, titles),
    titles,
    visible: liveDb.properties.filter((p) => !(view.config.hidden ?? []).includes(p.id)),
    setValue: (row: Row, prop: Property, value: unknown) => void saveValue(liveDb, setDb, row, prop, value),
    saveProperty,
    deleteProperty: (id) => {
      setDb({ ...liveDb, properties: liveDb.properties.filter((p) => p.id !== id) });
      api.dbDeleteProperty(id).catch(fail);
    },
    addProperty: async () => {
      try {
        const p = await api.dbAddProperty(pageId, `Propriété ${liveDb.properties.length + 1}`, "text");
        setDb((d) => (d ? { ...d, properties: [...d.properties, p] } : d));
      } catch (e) {
        fail(e);
      }
    },
    addRow,
    renameRow: (row, title) => api.pageRename(row.page.id, title).then(upsertPage).catch(fail),
  };

  const addView = async (type: ViewType) => {
    try {
      const config: ViewConfig = {};
      if (type === "board") config.groupBy = groupable(liveDb)[0]?.id ?? null;
      if (type === "calendar") config.dateProperty = liveDb.properties.find((p) => p.type === "date")?.id ?? null;
      const v = await api.dbAddView(pageId, VIEW_LABELS[type], type, config);
      setDb({ ...liveDb, views: [...liveDb.views, v] });
      setActive(v.id);
    } catch (e) {
      fail(e);
    }
  };

  /** Lignes et colonnes de la vue telles qu'affichées, en CSV pour un tableur. */
  const exportCsv = async (v: DbView) => {
    const dest = await save({
      title: "Exporter en CSV",
      defaultPath: `${safeFileName(`${displayTitle(liveDb.page)} - ${v.name}`)}.csv`,
      filters: [{ name: "CSV (tableur)", extensions: ["csv"] }],
    });
    if (!dest) return;
    try {
      const visible = liveDb.properties.filter((p) => !(v.config.hidden ?? []).includes(p.id));
      const rows = searchRows(liveDb, applyView(liveDb, v.config, titles), v.id === view.id ? query : "", titles);
      await api.exportWrite(dest, toCsv(liveDb, rows, visible, titles));
      useApp.getState().toast(`${rows.length} ligne${rows.length > 1 ? "s" : ""} exportée${rows.length > 1 ? "s" : ""} en CSV`);
    } catch (e) {
      fail(e);
    }
  };

  const menuItems = (v?: DbView): MenuItem[] =>
    v
      ? [
          {
            label: "Renommer la vue",
            onClick: async () => {
              const name = await askText({ title: "Renommer la vue", initial: v.name });
              if (!name?.trim()) return;
              setDb({ ...liveDb, views: liveDb.views.map((x) => (x.id === v.id ? { ...x, name } : x)) });
              api.dbUpdateView(v.id, name, v.type, v.config).catch(fail);
            },
          },
          { label: "Exporter la vue en CSV…", onClick: () => void exportCsv(v) },
          {
            label: "Supprimer la vue",
            danger: true,
            onClick: () =>
              api
                .dbDeleteView(v.id)
                .then(() => setDb({ ...liveDb, views: liveDb.views.filter((x) => x.id !== v.id) }))
                .catch(fail),
          },
        ]
      : (Object.keys(VIEW_LABELS) as ViewType[]).map((t) => ({ label: `Vue ${VIEW_LABELS[t]}`, onClick: () => addView(t) }));

  const View = { table: TableView, board: BoardView, list: ListView, gallery: GalleryView, calendar: CalendarView }[view.type];

  return (
    <div className="database">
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
          title="Ajouter une vue"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setViewMenu({ x: r.left, y: r.bottom + 4 });
          }}
        >
          +
        </button>
      </div>
      <Toolbar db={liveDb} view={view} onConfig={saveConfig} onNewRow={() => addRow()} query={query} onQuery={setQuery} />
      <View {...props} />
      {query.trim() && props.rows.length === 0 && (
        <p className="muted small db-empty">
          Aucune ligne ne contient « {query.trim()} ».{" "}
          <button className="link-btn" onClick={() => setQuery("")}>
            Effacer la recherche
          </button>
        </p>
      )}
      {viewMenu && <ContextMenu x={viewMenu.x} y={viewMenu.y} items={menuItems(viewMenu.view)} onClose={() => setViewMenu(null)} />}
    </div>
  );
}
