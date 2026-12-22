import { InlinePageIcon, PageIcon } from "../common/PageIcon";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { fileUrl } from "../../api";
import type { Database, DbView, Property, PropertyType, Row, ViewConfig } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon } from "../common/Icon";
import { Popover, usePopover } from "../common/Popover";
import { Cell } from "./Cells";
import { groupRows, moveKey, orderGroups, scalar, TITLE, TYPE_LABELS, type Group } from "./logic";
import { PropertyMenu } from "./PropertyMenu";
import { computeTotal, TOTAL_LABELS, totalKinds, type TotalKind } from "./totals";
import { locale, plural, t as tl } from "../../i18n";

export interface ViewProps {
  db: Database;
  view: DbView;
  rows: Row[];
  titles: Map<string, string>;
  visible: Property[];
  setValue: (row: Row, prop: Property, value: unknown) => void;
  saveConfig: (config: ViewConfig) => void;
  saveProperty: (p: Property) => void;
  deleteProperty: (id: string) => void;
  addProperty: (type: PropertyType) => void;
  /** Propriété tout juste créée : ses réglages s'ouvrent. */
  newProperty: string | null;
  onPropertyOpened: () => void;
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
        <InlinePageIcon icon={row.page.icon} />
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
  const button = useRef<HTMLButtonElement>(null);
  const isNew = props.newProperty === p.id;
  useEffect(() => {
    if (!isNew || !button.current) return;
    button.current.scrollIntoView({ block: "nearest", inline: "nearest" });
    pop.open({ currentTarget: button.current });
    props.onPropertyOpened();
  }, [isNew]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <th>
      <button ref={button} className="th-btn" onClick={pop.open} title={TYPE_LABELS[p.type]}>
        {p.name}
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={p.type === "formula" ? 380 : 300}>
          <PropertyMenu
            db={props.db}
            prop={p}
            titles={props.titles}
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

function AddProperty({ onAdd }: { onAdd: (type: PropertyType) => void }) {
  const pop = usePopover();
  return (
    <th className="add-col">
      <button className="th-btn" title={tl("Ajouter une propriété")} onClick={pop.open}>
        +
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={220}>
          <div className="picker">
            {(Object.keys(TYPE_LABELS) as PropertyType[]).map((type) => (
              <button
                key={type}
                className="picker-row"
                onClick={() => {
                  pop.close();
                  onAdd(type);
                }}
              >
                {TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </th>
  );
}

/** Calcul choisi pour une colonne, s'il a encore un sens (le type a pu changer). */
const chosenTotal = (props: ViewProps, p: Property): TotalKind | undefined =>
  totalKinds(props.db, p, props.titles).find((k) => k === props.view.config.totals?.[p.id]);

function TotalValue({ p, kind, rows, props }: { p: Property; kind: TotalKind; rows: Row[]; props: ViewProps }) {
  return (
    <>
      <span className="muted small">{TOTAL_LABELS[kind].short}</span> <strong>{computeTotal(props.db, rows, p, kind, props.titles) || "—"}</strong>
    </>
  );
}

function TotalCell({ p, props }: { p: Property; props: ViewProps }) {
  const pop = usePopover();
  const { config } = props.view;
  const kind = chosenTotal(props, p);
  const choose = (k: TotalKind | null) => {
    pop.close();
    const totals = { ...config.totals };
    if (k) totals[p.id] = k;
    else delete totals[p.id];
    props.saveConfig({ ...config, totals });
  };
  return (
    <td>
      <button className={`total-btn${kind ? "" : " unset"}`} aria-label={kind ? undefined : tl("Calculer {0}", p.name)} onClick={pop.open}>
        {kind ? <TotalValue p={p} kind={kind} rows={props.rows} props={props} /> : tl("Calculer")}
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={240}>
          <div className="picker">
            <button className={`picker-row${kind ? "" : " on"}`} onClick={() => choose(null)}>
              {tl("Aucun calcul")}
            </button>
            {totalKinds(props.db, p, props.titles).map((k) => (
              <button key={k} className={`picker-row${k === kind ? " on" : ""}`} onClick={() => choose(k)}>
                {TOTAL_LABELS[k].label}
                {k === kind && <span className="check-mark">✓</span>}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </td>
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
            <AddProperty onAdd={props.addProperty} />
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <GroupRows key={g.key} g={g} props={props} grouped={groups.length > 1 || g.key !== "*"} />
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="title-cell muted small">{plural(props.rows.length, "{0} ligne", "{0} lignes")}</td>
            {props.visible.map((p) => (
              <TotalCell key={p.id} p={p} props={props} />
            ))}
            <td />
          </tr>
        </tfoot>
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
      {props.visible.some((p) => chosenTotal(props, p)) && (
        <tr className="subtotal-row">
          <td className="title-cell muted small">{tl("Sous-total")}</td>
          {props.visible.map((p) => {
            const kind = chosenTotal(props, p);
            return <td key={p.id}>{kind && <span className="total-value"><TotalValue p={p} kind={kind} rows={g.rows} props={props} /></span>}</td>;
          })}
          <td />
        </tr>
      )}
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

const ROW_DRAG = "text/x-carnet-row";
const COLUMN_DRAG = "text/x-carnet-column";

export function BoardView(props: ViewProps) {
  const { config } = props.view;
  const prop = props.db.properties.find((p) => p.id === config.groupBy);
  const [over, setOver] = useState<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ key: string; after: boolean } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; key: string; alignRight?: boolean } | null>(null);
  const openPage = useApp((s) => s.openPage);
  if (!prop) return <p className="muted pad">{tl("Choisis la propriété des colonnes (bouton « Colonnes »). Il faut une propriété Sélection.")}</p>;
  const groups = orderGroups(groupRows(props.db, props.rows, prop.id), config.columnOrder?.[prop.id]);
  const keys = groups.map((g) => g.key);
  const valueFor = (key: string): unknown =>
    prop.type === "checkbox" ? key === "true" || null : key === "" ? null : prop.type === "multi_select" ? [key] : key;
  const move = (key: string, target: string, after: boolean) => {
    const next = moveKey(keys, key, target, after);
    if (next.some((k, i) => k !== keys[i])) props.saveConfig({ ...config, columnOrder: { ...config.columnOrder, [prop.id]: next } });
  };
  const isAfter = (e: DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX > r.left + r.width / 2;
  };
  const menuItems = (key: string): MenuItem[] => {
    const i = keys.indexOf(key);
    return [
      ...(i > 0 ? [{ icon: "arrowLeft" as const, label: tl("Déplacer à gauche"), onClick: () => move(key, keys[i - 1], false) }] : []),
      ...(i < keys.length - 1 ? [{ icon: "arrowRight" as const, label: tl("Déplacer à droite"), onClick: () => move(key, keys[i + 1], true) }] : []),
    ];
  };
  return (
    <div className="board">
      {groups.map((g) => (
        <div
          key={g.key}
          className={`board-col${over === g.key ? " over" : ""}${dragged === g.key ? " dragged" : ""}${slot?.key === g.key ? (slot.after ? " slot-after" : " slot-before") : ""}`}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(COLUMN_DRAG)) {
              e.preventDefault();
              setSlot({ key: g.key, after: isAfter(e) });
            } else if (e.dataTransfer.types.includes(ROW_DRAG)) {
              e.preventDefault();
              setOver(g.key);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            setOver(null);
            setSlot(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setOver(null);
            setSlot(null);
            if (e.dataTransfer.types.includes(COLUMN_DRAG)) {
              move(e.dataTransfer.getData(COLUMN_DRAG), g.key, isAfter(e));
              return;
            }
            const id = e.dataTransfer.getData(ROW_DRAG);
            const row = props.rows.find((r) => r.page.id === id);
            if (row) props.setValue(row, prop, valueFor(g.key));
          }}
        >
          <div
            className="board-head"
            draggable
            title={tl("Glisser pour déplacer la colonne")}
            onDragStart={(e) => {
              e.dataTransfer.setData(COLUMN_DRAG, g.key);
              e.dataTransfer.effectAllowed = "move";
              const col = e.currentTarget.parentElement!;
              const r = col.getBoundingClientRect();
              e.dataTransfer.setDragImage(col, e.clientX - r.left, e.clientY - r.top);
              setDragged(g.key);
            }}
            onDragEnd={() => {
              setDragged(null);
              setSlot(null);
            }}
            onContextMenu={(e) => {
              if (keys.length < 2) return;
              e.preventDefault();
              setMenu({ x: e.clientX, y: e.clientY, key: g.key });
            }}
          >
            {g.color ? <span className={`tag tag-${g.color}`}>{g.label}</span> : <span className="muted board-none">{g.label}</span>}
            <span className="muted small">{g.rows.length}</span>
            {keys.length > 1 && (
              <button
                className="icon-btn small board-menu"
                title={tl("Déplacer la colonne")}
                aria-label={`${tl("Déplacer la colonne")} ${g.label}`}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setMenu({ x: r.right, y: r.bottom + 4, key: g.key, alignRight: true });
                }}
              >
                <Icon name="more" size={15} />
              </button>
            )}
          </div>
          {g.rows.map((r) => (
            <div
              key={r.page.id}
              className="board-card"
              draggable
              onDragStart={(e) => e.dataTransfer.setData(ROW_DRAG, r.page.id)}
              onDragEnd={() => setOver(null)}
              onClick={() => openPage(r.page.id)}
            >
              <div className="card-title">
                <InlinePageIcon icon={r.page.icon} />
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
      {menu && <ContextMenu x={menu.x} y={menu.y} alignRight={menu.alignRight} items={menuItems(menu.key)} onClose={() => setMenu(null)} />}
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
            <InlinePageIcon icon={r.page.icon} />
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
          <div className="gallery-cover">{r.page.coverFile ? <img src={fileUrl(r.page.coverFile)} alt="" /> : <span><PageIcon icon={r.page.icon} size={36} /></span>}</div>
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
