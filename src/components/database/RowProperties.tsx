import { useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { Database, Property } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { t } from "../../i18n";
import { Cell, saveValue } from "./Cells";
import { onDatabaseChange } from "./embedded";

/** Propriétés d'une ligne de base, affichées en tête de sa page. */
export function RowProperties({ pageId }: { pageId: string }) {
  const { pages, fail, toast } = useApp();
  const [db, setDb] = useState<Database | null>(null);
  const titles = useMemo(() => new Map(pages.map((p) => [p.id, displayTitle(p)])), [pages]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      void api
        .dbRowOf(pageId)
        .then((r) => {
          if (!alive || !r) return;
          const parent = useApp.getState().pages.find((p) => p.id === r.row.page.parentId);
          setDb({ page: parent!, properties: r.properties, views: [], rows: [r.row] });
        })
        .catch(fail);
    load();
    const off = onDatabaseChange(`row:${pageId}`, load);
    return () => {
      alive = false;
      off();
    };
  }, [pageId, fail]);

  if (!db) return null;
  const writeProperty = (p: Property) => {
    setDb((d) => d && { ...d, properties: d.properties.map((x) => (x.id === p.id ? p : x)) });
    return api.dbUpdateProperty(p.id, p.name, p.type, p.options);
  };
  const saveProperty = (p: Property, undoText?: string) => {
    const old = db.properties.find((x) => x.id === p.id)!;
    writeProperty(p)
      .then(() => undoText && toast(undoText, "info", { label: t("Annuler"), run: () => void writeProperty(old).catch(fail) }))
      .catch((e) => {
        setDb((d) => d && { ...d, properties: d.properties.map((x) => (x.id === p.id ? old : x)) });
        fail(e);
      });
  };
  return (
    <div className="row-props">
      {db.properties.map((p) => (
        <div key={p.id} className="row-prop">
          <span className="row-prop-name">{p.name}</span>
          <span className="row-prop-value">
            <Cell
              db={db}
              prop={p}
              row={db.rows[0]}
              titles={titles}
              onPropertyChange={saveProperty}
              onChange={(v) => void saveValue((f) => setDb((d) => d && f(d)), db.rows[0], p, v)}
            />
          </span>
        </div>
      ))}
    </div>
  );
}
