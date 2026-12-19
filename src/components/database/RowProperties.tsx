import { useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { Database, Property, Row } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Cell, saveValue } from "./Cells";

/** Propriétés d'une ligne de base, affichées en tête de sa page. */
export function RowProperties({ pageId }: { pageId: string }) {
  const { pages, fail } = useApp();
  const [db, setDb] = useState<Database | null>(null);
  const [row, setRow] = useState<Row | null>(null);
  const titles = useMemo(() => new Map(pages.map((p) => [p.id, displayTitle(p)])), [pages]);

  useEffect(() => {
    let alive = true;
    api
      .dbRowOf(pageId)
      .then((r) => {
        if (!alive || !r) return;
        const parent = useApp.getState().pages.find((p) => p.id === r.row.page.parentId);
        setRow(r.row);
        setDb({ page: parent!, properties: r.properties, views: [], rows: [r.row] });
      })
      .catch(fail);
    return () => {
      alive = false;
    };
  }, [pageId, fail]);

  if (!db || !row) return null;
  const saveProperty = (p: Property) => {
    setDb({ ...db, properties: db.properties.map((x) => (x.id === p.id ? p : x)) });
    api.dbUpdateProperty(p.id, p.name, p.type, p.options).catch(fail);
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
              onChange={(v) =>
                void saveValue(db, (d) => {
                  setDb(d);
                  setRow(d.rows[0]);
                }, db.rows[0], p, v)
              }
            />
          </span>
        </div>
      ))}
    </div>
  );
}
