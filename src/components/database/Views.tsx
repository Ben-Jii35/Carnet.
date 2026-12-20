import { useMemo, useState } from "react";
import { fileUrl } from "../../api";
import type { Database, DbView, Property, Row } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Popover, usePopover } from "../common/Popover";
import { Cell } from "./Cells";
import { groupRows, scalar, TITLE, TYPE_LABELS, type Group } from "./logic";
import { PropertyMenu } from "./PropertyMenu";
import { locale, t as tl } from "../../i18n";

export interface ViewProps {
  db: Database;
  view: DbView;
  rows: Row[];
  titles: Map<string, string>;
  visible: Property[];
  setValue: (row: Row, prop: Property, value: unknown) => void;
  saveProperty: (p: Property) => void;
  deleteProperty: (id: string) => void;
  addProperty: () => void;
  addRow: (values?: Record<string, unknown>) => void;
  renameRow: (row: Row, title: string) => void;
}

function RowTitle({ row, onRename }: { row: Row; onRename: (t: string) => void }) {
  const openPage = useApp((s) => s.openPage);
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <input
        className="cell-input"
        autoFocus
        defaultValue={row.page.title}
        onBlur={(e) => {
          setEditing(false);
          if (e.target.value !== row.page.title) onRename(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  return (
    <span className="row-title">
      <button className="row-open" onClick={() => openPage(row.page.id)} title={tl("Ouvrir la page")}>
        {row.page.icon ? `${row.page.icon} ` : ""}
        {displayTitle(row.page)}
      </button>
      <button className="row-rename" title={tl("Renommer")} onClick={() => setEditing(true)}>
        ✎
      </button>
    </span>
  );
}

function HeaderCell({ p, props }: { p: Property; props: ViewProps }) {
  const pop = usePopover();
  return (
    <th>
      <button className="th-btn" onClick={pop.open} title={TYPE_LABELS[p.type]}>
        {p.name}
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={300}>
          <PropertyMenu
            db={props.db}
            prop={p}
            onSave={props.saveProperty}
            onDelete={() => {
              pop.close();
              props.deleteProperty(p.id);
            }}
          />
        </Popover>
      )}
    </th>
  );
}

function TableBody({ rows, props }: { rows: Row[]; props: ViewProps }) {
  return (
    <>
      {rows.map((r) => (
        <tr key={r.page.id}>
          <td className="title-cell">
            <RowTitle row={r} onRename={(t) => props.renameRow(r, t)} />
          </td>
          {props.visible.map((p) => (
            <td key={p.id} className={`cell-${p.type}`}>
              <Cell db={props.db} prop={p} row={r} titles={props.titles} onChange={(v) => props.setValue(r, p, v)} onPropertyChange={props.saveProperty} />
            </td>
          ))}
          <td />
        </tr>
      ))}
    </>
  );
}

export function TableView(props: ViewProps) {
  const groups: Group[] = props.view.config.groupBy ? groupRows(props.db, props.rows, props.view.config.groupBy) : [{ key: "*", label: "", rows: props.rows }];
  return (
    <div className="db-table-wrap">
      <table className="db-table">
        <thead>
          <tr>
            <th className="title-cell">{tl("Nom")}</th>
            {props.visible.map((p) => (
              <HeaderCell key={p.id} p={p} props={props} />
            ))}
            <th className="add-col">
              <button className="th-btn" title={tl("Ajouter une propriété")} onClick={props.addProperty}>
                +
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <GroupRows key={g.key} g={g} props={props} grouped={groups.length > 1 || g.key !== "*"} />
          ))}
        </tbody>
      </table>
      <button className="db-add-row" onClick={() => props.addRow()}>
        {tl("+ Nouvelle ligne")}
      </button>
    </div>
  );
}

function GroupRows({ g, props, grouped }: { g: Group; props: ViewProps; grouped: boolean }) {
  if (!grouped) return <TableBody rows={g.rows} props={props} />;
  if (!g.rows.length && g.key === "") return null;
  return (
    <>
      <tr className="group-row">
        <td colSpan={props.visible.length + 2}>
          {g.color ? <span className={`tag tag-${g.color}`}>{g.label}</span> : <strong>{g.label}</strong>}
          <span className="muted small"> {g.rows.length}</span>
        </td>
      </tr>
      <TableBody rows={g.rows} props={props} />
    </>
  );
}

function CardProps({ r, props, skip }: { r: Row; props: ViewProps; skip?: string }) {
  return (
    <div className="card-props">
      {props.visible
        .filter((p) => p.id !== skip)
        .map((p) => {
          const v = scalar(props.db, r, p, props.titles);
          if (v === null || v === false || v === "") return null;
          return (
            <div key={p.id} className="card-prop">
              <Cell db={props.db} prop={p} row={r} titles={props.titles} onChange={(val) => props.setValue(r, p, val)} onPropertyChange={props.saveProperty} compact />
            </div>
          );
        })}
    </div>
  );
}

export function BoardView(props: ViewProps) {
  const groupBy = props.view.config.groupBy;
  const prop = props.db.properties.find((p) => p.id === groupBy);
  const [over, setOver] = useState<string | null>(null);
  const openPage = useApp((s) => s.openPage);
  if (!prop) return <p className="muted pad">{tl("Choisis la propriété des colonnes (bouton « Colonnes »). Il faut une propriété Sélection.")}</p>;
  const groups = groupRows(props.db, props.rows, prop.id);
  const valueFor = (key: string): unknown =>
    prop.type === "checkbox" ? key === "true" || null : key === "" ? null : prop.type === "multi_select" ? [key] : key;
  return (
    <div className="board">
      {groups.map((g) => (
        <div
          key={g.key}
          className={`board-col${over === g.key ? " over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(g.key);
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            setOver(null);
            const id = e.dataTransfer.getData("text/x-carnet-row");
            const row = props.rows.find((r) => r.page.id === id);
            if (row) props.setValue(row, prop, valueFor(g.key));
          }}
        >
          <div className="board-head">
            {g.color ? <span className={`tag tag-${g.color}`}>{g.label}</span> : <span className="muted">{g.label}</span>}
            <span className="muted small">{g.rows.length}</span>
          </div>
          {g.rows.map((r) => (
            <div
              key={r.page.id}
              className="board-card"
              draggable
              onDragStart={(e) => e.dataTransfer.setData("text/x-carnet-row", r.page.id)}
              onClick={() => openPage(r.page.id)}
            >
              <div className="card-title">
                {r.page.icon ? `${r.page.icon} ` : ""}
                {displayTitle(r.page)}
              </div>
              <CardProps r={r} props={props} skip={prop.id} />
            </div>
          ))}
          <button className="db-add-row" onClick={() => props.addRow({ [prop.id]: valueFor(g.key) })}>
            {tl("+ Nouvelle")}
          </button>
        </div>
      ))}
    </div>
  );
}

export function ListView(props: ViewProps) {
  const openPage = useApp((s) => s.openPage);
  return (
    <div className="db-list">
      {props.rows.map((r) => (
        <div key={r.page.id} className="db-list-row" onClick={() => openPage(r.page.id)}>
          <span className="card-title">
            {r.page.icon ? `${r.page.icon} ` : ""}
            {displayTitle(r.page)}
          </span>
          <CardProps r={r} props={props} />
        </div>
      ))}
      <button className="db-add-row" onClick={() => props.addRow()}>
        {tl("+ Nouvelle ligne")}
      </button>
    </div>
  );
}

export function GalleryView(props: ViewProps) {
  const openPage = useApp((s) => s.openPage);
  return (
    <div className="gallery">
      {props.rows.map((r) => (
        <div key={r.page.id} className="gallery-card" onClick={() => openPage(r.page.id)}>
          <div className="gallery-cover">{r.page.coverFile ? <img src={fileUrl(r.page.coverFile)} alt="" /> : <span>{r.page.icon ?? ""}</span>}</div>
          <div className="gallery-body">
            <div className="card-title">{displayTitle(r.page)}</div>
            <CardProps r={r} props={props} />
          </div>
        </div>
      ))}
      <button className="gallery-card add" onClick={() => props.addRow()}>
        {tl("+ Nouvelle")}
      </button>
    </div>
  );
}

const WEEKDAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function CalendarView(props: ViewProps) {
  const openPage = useApp((s) => s.openPage);
  const dateId = props.view.config.dateProperty ?? props.db.properties.find((p) => p.type === "date")?.id;
  const prop = props.db.properties.find((p) => p.id === dateId);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const days = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - ((month.getDay() + 6) % 7)); // lundi
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [month]);
  if (!prop) return <p className="muted pad">{tl("Ajoute une propriété Date pour utiliser le calendrier.")}</p>;
  const byDay = new Map<string, Row[]>();
  for (const r of props.rows) {
    const v = r.values[prop.id];
    if (typeof v === "string") byDay.set(v.slice(0, 10), [...(byDay.get(v.slice(0, 10)) ?? []), r]);
  }
  const today = iso(new Date());
  const undated = props.rows.filter((r) => typeof r.values[prop.id] !== "string");
  return (
    <div className="calendar">
      <div className="cal-head">
        <button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
          ‹
        </button>
        <strong>{month.toLocaleDateString(locale(), { month: "long", year: "numeric" })}</strong>
        <button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
          ›
        </button>
        <button className="btn small ghost" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
          {tl("Aujourd'hui")}
        </button>
        {undated.length > 0 && <span className="muted small">{undated.length} {tl("ligne(s) sans date")}</span>}
      </div>
      <div className="cal-grid">
        {WEEKDAYS.map((w) => (
          <div key={w} className="cal-weekday">
            {w}
          </div>
        ))}
        {days.map((d) => {
          const key = iso(d);
          return (
            <div
              key={key}
              className={`cal-day${d.getMonth() !== month.getMonth() ? " out" : ""}${key === today ? " today" : ""}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const id = e.dataTransfer.getData("text/x-carnet-row");
                const row = props.rows.find((r) => r.page.id === id);
                if (row) props.setValue(row, prop, key);
              }}
            >
              <div className="cal-num">
                <span>{d.getDate()}</span>
                <button className="cal-add" title={tl("Ajouter ce jour")} onClick={() => props.addRow({ [prop.id]: key })}>
                  +
                </button>
              </div>
              {(byDay.get(key) ?? []).map((r) => (
                <button
                  key={r.page.id}
                  className="cal-item"
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/x-carnet-row", r.page.id)}
                  onClick={() => openPage(r.page.id)}
                >
                  {displayTitle(r.page)}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export { TITLE };
