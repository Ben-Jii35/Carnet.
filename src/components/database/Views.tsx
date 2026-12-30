import { InlinePageIcon, PageIcon } from "../common/PageIcon";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { fileUrl } from "../../api";
import type { Database, DbView, Property, PropertyType, Row, ViewConfig } from "../../api/types";
import { inActivePane, useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon } from "../common/Icon";
import { Popover, usePopover } from "../common/Popover";
import { askText } from "../common/prompt";
import { Cell } from "./Cells";
import { ChoiceEditor } from "./Choices";
import { isImage } from "./Files";
import { gridEvents } from "./grid";
import { ADDABLE, cellText, filesOf, groupable, groupRows, isComputed, moveKey, newChoice, orderGroups, scalar, TITLE, TYPE_LABELS, UNGROUPED, withChoice, type Group } from "./logic";
import { isOtherBlock, isTyping } from "./history";
import { PropertyMenu } from "./PropertyMenu";
import { SelectionBar } from "./SelectionBar";
import { toggleRow } from "./selection";
import { LARGE, useGrowing, useWidest, VirtualRows } from "./virtual";
import { computeTotal, TOTAL_LABELS, totalKinds, type TotalKind } from "./totals";
import { locale, plural, t as tl } from "../../i18n";

export interface ViewProps {
  db: Database;
  view: DbView;
  rows: Row[];
  titles: Map<string, string>;
  visible: Property[];
  setValue: (row: Row, prop: Property, value: unknown) => void;
  /** Change une propriété pour plusieurs lignes (identifiant de page → valeur). */
  setValues: (prop: Property, values: Record<string, unknown>) => void;
  trashRows: (rows: Row[]) => void;
  duplicateRow: (row: Row) => void;
  saveConfig: (config: ViewConfig) => void;
  /** `undoText` : message affiché avec un bouton « Annuler ». */
  saveProperty: (p: Property, undoText?: string) => void;
  deleteProperty: (id: string) => void;
  addProperty: (type: PropertyType) => void;
  /** Place une colonne juste avant ou juste après une autre. */
  moveProperty: (id: string, target: string, after: boolean) => void;
  /** Propriété tout juste créée : ses réglages s'ouvrent. */
  newProperty: string | null;
  onPropertyOpened: () => void;
  addRow: (values?: Record<string, unknown>) => void;
  /** Plusieurs colonnes d'une ligne en une seule étape. */
  setRowValues: (row: Row, values: Record<string, unknown>) => void;
  /** Garde la fiche comme modèle pour les suivantes. */
  saveTemplate: (row: Row) => void;
  renameRow: (row: Row, title: string) => void;
  /** Ligne tout juste créée, dont on tape le nom sur place. */
  naming: string | null;
  onNamed: (title: string) => void;
  /** Cellules collées à partir d'une ligne et d'une colonne ; `order` : les lignes affichées. */
  pasteCells: (rowId: string, column: string, cells: string[][], order: string[]) => void;
}

/** Nom d'une ligne tapé sur place. Échap garde l'ancien. */
function TitleInput({ initial, onDone, fresh }: { initial: string; onDone: (title: string) => void; fresh?: boolean }) {
  const cancelled = useRef(false);
  return (
    <input
      className={`cell-input${fresh ? " naming" : ""}`}
      autoFocus
      defaultValue={initial}
      placeholder={fresh ? tl("Nom") : undefined}
      aria-label={fresh ? tl("Nom de la nouvelle ligne") : tl("Nom")}
      draggable={false}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => onDone(cancelled.current ? initial : e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== "Escape") return;
        cancelled.current = e.key === "Escape";
        const input = e.target as HTMLInputElement;
        (input.closest<HTMLElement>("td[data-cell]") ?? { focus: () => input.blur() }).focus({ preventScroll: true });
      }}
    />
  );
}

/** Nom d'une fiche dans une carte ou une liste, ou son champ si elle vient d'être créée. */
export const CardTitle = ({ r, props }: { r: Row; props: ViewProps }) => (props.naming === r.page.id ? <TitleInput fresh initial={r.page.title} onDone={props.onNamed} /> : <>{displayTitle(r.page)}</>);

function RowTitle({ row, props }: { row: Row; props: ViewProps }) {
  const openPage = useApp((s) => s.openPage);
  const [editing, setEditing] = useState(false);
  if (props.naming === row.page.id) return <TitleInput fresh initial={row.page.title} onDone={props.onNamed} />;
  if (editing)
    return (
      <TitleInput
        initial={row.page.title}
        onDone={(title) => {
          setEditing(false);
          if (title !== row.page.title) props.renameRow(row, title);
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

/** Menu d'une ligne (clic droit ou « … »), le même dans toutes les vues. `extra` : actions propres à la vue. */
export function useRowMenu(props: ViewProps, extra: (row: Row) => MenuItem[] = () => []) {
  const openPage = useApp((s) => s.openPage);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string; alignRight?: boolean } | null>(null);
  const close = useCallback(() => setMenu(null), []);
  const row = menu && props.rows.find((r) => r.page.id === menu.id);
  const items = (r: Row): MenuItem[] => [
    { icon: "page", label: tl("Ouvrir"), onClick: () => openPage(r.page.id) },
    {
      icon: "rename",
      label: tl("Renommer"),
      onClick: async () => {
        const title = await askText({ title: tl("Renommer"), label: tl("Nom"), initial: r.page.title });
        if (title !== null && title.trim() !== r.page.title) props.renameRow(r, title.trim());
      },
    },
    ...extra(r),
    ...(r.page.isLocked
      ? []
      : [
          { icon: "copy" as const, label: tl("Dupliquer"), onClick: () => props.duplicateRow(r) },
          { icon: "template" as const, label: tl("Garder comme modèle de fiche"), onClick: () => props.saveTemplate(r) },
        ]),
    { icon: "trash", label: tl("Mettre à la corbeille"), danger: true, onClick: () => props.trashRows([r]) },
  ];
  return {
    onContextMenu: (r: Row) => (e: MouseEvent<HTMLElement>) => {
      // Dans un champ ou sur un lien, le menu habituel (coller, copier le lien) reste.
      if ((e.target as Element).closest("input:not([type=checkbox]), a")) return;
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY, id: r.page.id });
    },
    more: (r: Row) => (
      <button
        className="icon-btn small row-more"
        title={tl("Options")}
        aria-label={tl("Options de {0}", displayTitle(r.page))}
        onClick={(e) => {
          e.stopPropagation();
          const b = e.currentTarget.getBoundingClientRect();
          setMenu({ x: b.right, y: b.bottom + 4, id: r.page.id, alignRight: true });
        }}
      >
        <Icon name="more" size={15} />
      </button>
    ),
    /** Appelé au rendu de la vue, une fois ses groupes calculés. */
    render: () => menu && row && <ContextMenu key={`${menu.id}-${menu.x}-${menu.y}`} x={menu.x} y={menu.y} alignRight={menu.alignRight} items={items(row)} onClose={close} />,
  };
}

const MIN_WIDTH = 60;
/** Colonne ajoutée après un premier réglage des largeurs. */
const DEFAULT_WIDTH = 160;

/** Bord droit d'un en-tête : glisser ou flèches pour la largeur, double-clic pour revenir à l'automatique. */
function ColumnResizer({ name, width, onDrag, onCommit, onReset }: {
  name: string;
  width: number | undefined;
  /** Appelé au début du geste ; renvoie la fonction qui décale la largeur de `dx` pixels. */
  onDrag: () => (dx: number) => void;
  onCommit: () => void;
  onReset: () => void;
}) {
  const start = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const x = e.clientX;
    let resize: ((dx: number) => void) | null = null;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (!resize && Math.abs(ev.clientX - x) < 3) return; // un simple clic ne fige pas les largeurs
      resize ??= onDrag();
      resize(ev.clientX - x);
    };
    const end = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      if (resize) onCommit();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  };
  return (
    <span
      className="col-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={tl("Largeur de {0}", name)}
      aria-valuenow={width ?? DEFAULT_WIDTH}
      aria-valuemin={MIN_WIDTH}
      tabIndex={0}
      title={tl("Glisser pour changer la largeur, double-clic pour la largeur automatique")}
      onPointerDown={start}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        onDrag()(e.key === "ArrowRight" ? 16 : -16);
        onCommit();
      }}
    />
  );
}

const PROPERTY_DRAG = "text/x-carnet-property";

function HeaderCell({ p, props, style, resizer }: { p: Property; props: ViewProps; style?: CSSProperties; resizer: ReactNode }) {
  const pop = usePopover();
  const button = useRef<HTMLButtonElement>(null);
  const isNew = props.newProperty === p.id;
  useEffect(() => {
    if (!isNew || !button.current) return;
    button.current.scrollIntoView({ block: "nearest", inline: "nearest" });
    pop.open({ currentTarget: button.current });
    props.onPropertyOpened();
  }, [isNew]); // eslint-disable-line react-hooks/exhaustive-deps
  const [drop, setDrop] = useState<"before" | "after" | null>(null);
  const { config } = props.view;
  const sorted = config.sorts?.find((s) => s.propertyId === p.id)?.direction;
  const at = props.visible.indexOf(p);
  /** Cette colonne trie en premier ; les autres tris départagent. */
  const sort = (direction: "asc" | "desc") => {
    const others = (config.sorts ?? []).filter((s) => s.propertyId !== p.id);
    props.saveConfig({ ...config, sorts: sorted === direction ? others : [{ propertyId: p.id, direction }, ...others] });
  };
  const act = (run: () => void) => () => {
    pop.close();
    run();
  };
  const move = (dir: -1 | 1) => props.moveProperty(p.id, props.visible[at + dir].id, dir > 0);
  const actions: MenuItem[] = [
    { icon: "arrowUp", label: sorted === "asc" ? tl("Ne plus trier") : tl("Trier, croissant"), onClick: act(() => sort("asc")) },
    { icon: "arrowDown", label: sorted === "desc" ? tl("Ne plus trier") : tl("Trier, décroissant"), onClick: act(() => sort("desc")) },
    ...(at > 0 ? [{ icon: "arrowLeft" as const, label: tl("Vers la gauche"), onClick: act(() => move(-1)) }] : []),
    ...(at < props.visible.length - 1 ? [{ icon: "arrowRight" as const, label: tl("Vers la droite"), onClick: act(() => move(1)) }] : []),
    { icon: "eyeOff", label: tl("Masquer dans la vue"), onClick: act(() => props.saveConfig({ ...config, hidden: [...(config.hidden ?? []), p.id] })) },
  ];
  const side = (e: DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX > r.left + r.width / 2 ? "after" : "before";
  };
  return (
    <th
      data-col={p.id}
      style={style}
      className={drop ? `drop-${drop}` : undefined}
      aria-sort={sorted && (sorted === "asc" ? "ascending" : "descending")}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(PROPERTY_DRAG)) return;
        e.preventDefault();
        setDrop(side(e));
      }}
      onDragLeave={() => setDrop(null)}
      onDrop={(e) => {
        setDrop(null);
        const id = e.dataTransfer.getData(PROPERTY_DRAG);
        // Une colonne d'une autre base affichée dans la même page ne vient pas ici.
        if (id && id !== p.id && props.visible.some((x) => x.id === id)) props.moveProperty(id, p.id, side(e) === "after");
      }}
    >
      {resizer}
      <button
        ref={button}
        className="th-btn"
        onClick={pop.open}
        title={tl("{0} · glisser pour déplacer", TYPE_LABELS[p.type])}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(PROPERTY_DRAG, p.id);
          e.dataTransfer.effectAllowed = "move";
        }}
      >
        {p.name}
        {sorted && <Icon name={sorted === "asc" ? "arrowUp" : "arrowDown"} size={12} />}
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={p.type === "formula" ? 380 : 300}>
          <PropertyMenu
            db={props.db}
            prop={p}
            titles={props.titles}
            actions={actions}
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

interface Selection {
  ids: ReadonlySet<string>;
  toggle: (id: string, range: boolean) => void;
  onContextMenu: (row: Row) => (e: MouseEvent<HTMLElement>) => void;
}

function TableBody({ rows, props, selection }: { rows: Row[]; props: ViewProps; selection: Selection }) {
  return (
    <VirtualRows
      rows={rows}
      large={props.rows.length > LARGE}
      columns={props.visible.length + 2}
      render={(r) => (
        <tr key={r.page.id} data-row={r.page.id} className={selection.ids.has(r.page.id) ? "selected" : undefined} onContextMenu={selection.onContextMenu(r)}>
          <td className="title-cell" data-cell={TITLE} tabIndex={-1}>
            <div className="title-line">
              <input
                type="checkbox"
                className="row-check"
                aria-label={tl("Sélectionner {0}", displayTitle(r.page))}
                checked={selection.ids.has(r.page.id)}
                onMouseDown={(e) => e.shiftKey && e.preventDefault()} // pas de texte surligné
                onChange={(e) => selection.toggle(r.page.id, (e.nativeEvent as globalThis.MouseEvent).shiftKey)}
              />
              <RowTitle row={r} props={props} />
            </div>
          </td>
          {props.visible.map((p) => (
            <td key={p.id} className={`col-${p.type}`} data-cell={p.id} tabIndex={-1}>
              <Cell db={props.db} prop={p} row={r} titles={props.titles} onChange={(v) => props.setValue(r, p, v)} onPropertyChange={props.saveProperty} />
            </td>
          ))}
          <td />
        </tr>
      )}
    />
  );
}

/**
 * Lignes invisibles et sans hauteur au contenu le plus long de chaque colonne : la largeur
 * automatique reste la même quand le défilement change les lignes affichées.
 */
function ColumnSizer({ props }: { props: ViewProps }) {
  const texts = [(r: Row) => displayTitle(r.page), ...props.visible.map((p) => (r: Row) => String(scalar(props.db, r, p, props.titles) ?? ""))];
  const rows = useWidest(props.rows, texts, [props.rows, props.db.properties, props.view.config.hidden, props.titles]);
  if (!rows.length) return null;
  return (
    <tbody className="column-sizer" aria-hidden="true">
      {rows.map((r) => (
        <tr key={r.page.id}>
          <td className="title-cell">
            <div className="title-line">
              <span className="row-check" />
              <span className="row-title">
                <span className="row-open">
                  <InlinePageIcon icon={r.page.icon} />
                  {displayTitle(r.page)}
                </span>
                <span className="row-rename">✎</span>
              </span>
            </div>
          </td>
          {props.visible.map((p) => (
            <td key={p.id}>
              <div>
                <Cell db={props.db} prop={p} row={r} titles={props.titles} onChange={() => {}} onPropertyChange={() => {}} />
              </div>
            </td>
          ))}
          <td />
        </tr>
      ))}
    </tbody>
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
            {ADDABLE.map((type) => (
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
  const { groups, closed, toggle: toggleGroup } = useGroups(props);
  const { config } = props.view;

  // Largeurs : automatiques tant qu'aucune n'est réglée. Au premier geste, on fige celles affichées.
  const table = useRef<HTMLTableElement>(null);
  const [live, setLive] = useState<Record<string, number> | null>(null);
  const latest = useRef<Record<string, number> | null>(null);
  const widths = live ?? config.widths;
  const widthOf = (id: string) => widths?.[id] ?? DEFAULT_WIDTH;
  const resizer = (id: string, name: string) => (
    <ColumnResizer
      name={name}
      width={widths?.[id]}
      onDrag={() => {
        const shown = [...table.current!.querySelectorAll<HTMLElement>("th[data-col]")].map((th) => [th.dataset.col!, Math.round(th.getBoundingClientRect().width)]);
        const base: Record<string, number> = { ...config.widths, ...Object.fromEntries(shown) };
        return (dx) => {
          latest.current = { ...base, [id]: Math.max(MIN_WIDTH, Math.round(base[id] + dx)) };
          setLive(latest.current);
        };
      }}
      onCommit={() => {
        if (latest.current) props.saveConfig({ ...config, widths: latest.current });
        latest.current = null;
        setLive(null);
      }}
      onReset={() => config.widths && props.saveConfig({ ...config, widths: undefined })}
    />
  );
  const cellStyle = (id: string): CSSProperties | undefined => (widths ? { width: widthOf(id) } : undefined);
  const total = [TITLE, ...props.visible.map((p) => p.id)].reduce((sum, id) => sum + widthOf(id), 0);

  // Sélection : seules les lignes affichées comptent (un filtre ou un groupe replié peut en cacher).
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const order = [...new Set(groups.flatMap((g) => (closed.has(g.key) ? [] : g.rows.map((r) => r.page.id))))];
  const visible = new Set(order);
  const selected = props.rows.filter((r) => checked.has(r.page.id) && visible.has(r.page.id));
  const rowMenu = useRowMenu(props);
  const selection: Selection = {
    onContextMenu: rowMenu.onContextMenu,
    ids: checked,
    toggle: (id, range) => {
      setChecked(toggleRow(new Set(selected.map((r) => r.page.id)), order, id, anchor.current, range));
      anchor.current = id;
    },
  };
  const clear = () => setChecked(new Set());
  const trash = () => {
    clear();
    props.trashRows(selected);
  };
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (!selected.length || e.defaultPrevented || isTyping(e.target) || isOtherBlock(e.target, table.current) || !inActivePane(table.current) || document.querySelector(".modal, .popover, .menu")) return;
    if (e.key === "Escape") clear();
    else if (e.key === "Delete") trash();
  };
  useEffect(() => {
    // En capture : un panneau que la même touche ferme est encore là, et garde la priorité.
    const onKey = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const cell = (rowId: string, column: string) => ({ row: props.rows.find((r) => r.page.id === rowId), prop: props.visible.find((p) => p.id === column) });
  const grid = gridEvents({
    selecting: selected.length > 0,
    text: (rowId, column) => {
      const { row, prop } = cell(rowId, column);
      return !row ? "" : prop ? cellText(props.db, row, prop, props.titles) : displayTitle(row.page);
    },
    clear: (rowId, column) => {
      const { row, prop } = cell(rowId, column);
      if (row && prop && !isComputed(prop)) props.setValue(row, prop, null);
    },
    paste: (rowId, column, cells) => props.pasteCells(rowId, column, cells, order),
  });

  return (
    <div className="db-table-area">
      <div className="db-table-wrap">
        <table {...grid} ref={table} className={`db-table${widths ? " sized" : ""}${selected.length ? " selecting" : ""}`} style={widths && { width: total + 36 }}>
          <thead>
            <tr>
              <th className="title-cell" data-col={TITLE} style={cellStyle(TITLE)}>
                {resizer(TITLE, tl("Nom"))}
                <div className="title-line">
                  <input
                    type="checkbox"
                    className="row-check"
                    aria-label={tl("Tout sélectionner")}
                    disabled={!order.length}
                    checked={order.length > 0 && selected.length === order.length}
                    ref={(el) => {
                      if (el) el.indeterminate = selected.length > 0 && selected.length < order.length;
                    }}
                    onChange={() => setChecked(selected.length === order.length ? new Set() : new Set(order))}
                  />
                  {tl("Nom")}
                </div>
              </th>
              {props.visible.map((p) => (
                <HeaderCell key={p.id} p={p} props={props} style={cellStyle(p.id)} resizer={resizer(p.id, p.name)} />
              ))}
              <AddProperty onAdd={props.addProperty} />
            </tr>
          </thead>
          {!widths && <ColumnSizer props={props} />}
          {groups.map((g) => (
            <GroupRows key={g.key} g={g} props={props} selection={selection} grouped={g.key !== UNGROUPED} closed={closed.has(g.key)} onToggle={() => toggleGroup(g.key)} />
          ))}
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
      {rowMenu.render()}
      {selected.length > 0 && (
        <SelectionBar db={props.db} rows={selected} titles={props.titles} onValues={props.setValues} onPropertyChange={props.saveProperty} onTrash={trash} onClear={clear} />
      )}
    </div>
  );
}

/** Groupes d'un tableau ou d'une liste, et ceux qui sont repliés (le temps de l'affichage). */
function useGroups(props: ViewProps) {
  const { db, rows, titles, view } = props;
  const by = view.config.groupBy;
  const groups = useMemo(() => groupRows(db, rows, by, titles), [db, rows, by, titles]);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setClosed(new Set()), [by]);
  const toggle = (key: string) =>
    setClosed((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return { groups, closed, toggle };
}

/** Titre d'un groupe : le replie, et ajoute une ligne qui en fait partie. */
function GroupHead({ g, props, closed, onToggle }: { g: Group; props: ViewProps; closed: boolean; onToggle: () => void }) {
  const prop = groupable(props.db).find((p) => p.id === props.view.config.groupBy);
  return (
    <div className="group-head">
      <button className="group-toggle" aria-expanded={!closed} onClick={onToggle}>
        <Icon name={closed ? "chevronRight" : "chevronDown"} size={14} />
        {g.color ? <span className={`tag tag-${g.color}`}>{g.label}</span> : <strong>{g.label}</strong>}
        <span className="muted small">{g.rows.length}</span>
      </button>
      {prop && (
        <button
          className="icon-btn small group-add"
          title={tl("Nouvelle ligne dans « {0} »", g.label)}
          aria-label={tl("Nouvelle ligne dans « {0} »", g.label)}
          onClick={() => props.addRow({ [prop.id]: prop.type === "checkbox" ? g.key === "true" : !g.key ? null : prop.type === "multi_select" ? [g.key] : g.key })}
        >
          <Icon name="plus" size={14} />
        </button>
      )}
    </div>
  );
}

function GroupRows({ g, props, selection, grouped, closed, onToggle }: { g: Group; props: ViewProps; selection: Selection; grouped: boolean; closed: boolean; onToggle: () => void }) {
  if (!grouped) return <TableBody rows={g.rows} props={props} selection={selection} />;
  if (!g.rows.length && g.key === "") return null;
  return (
    <>
      <tbody>
        <tr className="group-row">
          <td colSpan={props.visible.length + 2}>
            <GroupHead g={g} props={props} closed={closed} onToggle={onToggle} />
          </td>
        </tr>
      </tbody>
      {!closed && <TableBody rows={g.rows} props={props} selection={selection} />}
      {props.visible.some((p) => chosenTotal(props, p)) && (
        <tbody>
          <tr className="subtotal-row">
            <td className="title-cell muted small">{tl("Sous-total")}</td>
            {props.visible.map((p) => {
              const kind = chosenTotal(props, p);
              return <td key={p.id}>{kind && <span className="total-value"><TotalValue p={p} kind={kind} rows={g.rows} props={props} /></span>}</td>;
            })}
            <td />
          </tr>
        </tbody>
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

/** Cartes ou lignes d'une vue : les premières, puis la suite en approchant du bas. */
function Growing({ rows, children }: { rows: Row[]; children: (r: Row) => ReactNode }) {
  const { shown, end } = useGrowing(rows.length);
  return (
    <>
      {rows.slice(0, shown).map(children)}
      {shown < rows.length && <span ref={end} className="grow-end" />}
    </>
  );
}

const ROW_DRAG = "text/x-carnet-row";
const COLUMN_DRAG = "text/x-carnet-column";

export function BoardView(props: ViewProps) {
  const { config } = props.view;
  // Une propriété devenue date ou texte ne fait plus de colonnes : y déposer une fiche abîmerait sa valeur.
  const prop = groupable(props.db).find((p) => p.id === config.groupBy);
  const [over, setOver] = useState<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ key: string; after: boolean } | null>(null);
  const [menu, setMenu] = useState<{ anchor: DOMRect; key: string } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const openPage = useApp((s) => s.openPage);
  const rowMenu = useRowMenu(props, (r) =>
    prop
      ? groups
          .filter((g) => !g.rows.includes(r))
          .map((g) => ({ icon: "arrowRight", label: tl("Déplacer vers « {0} »", g.label), onClick: () => props.setValue(r, prop, valueFor(g.key)) }))
      : [],
  );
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
  const choices = prop.options.choices ?? [];
  const isChoice = prop.type !== "checkbox";
  const addColumn = async () => {
    const name = (await askText({ title: tl("Nouvelle colonne"), label: tl("Nom"), confirmLabel: tl("Créer") }))?.trim();
    if (name) props.saveProperty({ ...prop, options: { ...prop.options, choices: [...choices, newChoice(name, choices)] } });
  };
  const columnMenu = (key: string) => {
    const i = keys.indexOf(key);
    const choice = choices.find((c) => c.id === key);
    const moveItem = (icon: "arrowLeft" | "arrowRight", label: string, target: string, after: boolean) => (
      <button
        className="menu-item"
        role="menuitem"
        onClick={() => {
          closeMenu();
          move(key, target, after);
        }}
      >
        <Icon name={icon} />
        <span className="menu-label">{label}</span>
      </button>
    );
    const moves = (
      <>
        {i > 0 && moveItem("arrowLeft", tl("Déplacer à gauche"), keys[i - 1], false)}
        {i < keys.length - 1 && moveItem("arrowRight", tl("Déplacer à droite"), keys[i + 1], true)}
      </>
    );
    return (
      <div className="column-menu">
        {!choice && moves}
        {choice && (
          <ChoiceEditor
            choice={choice}
            deleteLabel={tl("Supprimer la colonne")}
            onSave={(c) => props.saveProperty(withChoice(prop, c.id, c))}
            onDelete={() => {
              closeMenu();
              // Les fiches restent : elles passent dans « Sans … ».
              props.saveProperty(withChoice(prop, choice.id, null), tl("Colonne « {0} » supprimée, ses fiches sont gardées", choice.name));
            }}
          >
            {moves}
          </ChoiceEditor>
        )}
      </div>
    );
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
              e.preventDefault();
              setMenu({ anchor: new DOMRect(e.clientX, e.clientY), key: g.key });
            }}
          >
            {g.color ? <span className={`tag tag-${g.color}`}>{g.label}</span> : <span className="muted board-none">{g.label}</span>}
            <span className="muted small">{g.rows.length}</span>
            <button
              className="icon-btn small board-menu"
              title={tl("Options de la colonne")}
              aria-label={`${tl("Options de la colonne")} ${g.label}`}
              onClick={(e) => setMenu({ anchor: e.currentTarget.getBoundingClientRect(), key: g.key })}
            >
              <Icon name="more" size={15} />
            </button>
          </div>
          <Growing rows={g.rows}>
            {(r) => (
              <div
                key={r.page.id}
                className="board-card"
                draggable
                onDragStart={(e) => e.dataTransfer.setData(ROW_DRAG, r.page.id)}
                onDragEnd={() => setOver(null)}
                onClick={() => openPage(r.page.id)}
                onContextMenu={rowMenu.onContextMenu(r)}
              >
                <div className="card-title">
                  <InlinePageIcon icon={r.page.icon} />
                  <CardTitle r={r} props={props} />
                </div>
                {rowMenu.more(r)}
                <CardProps r={r} props={props} skip={prop.id} />
              </div>
            )}
          </Growing>
          <button className="db-add-row" onClick={() => props.addRow({ [prop.id]: valueFor(g.key) })}>
            {tl("+ Nouvelle")}
          </button>
        </div>
      ))}
      {isChoice && (
        <button className="board-add" title={tl("Ajouter une colonne")} aria-label={tl("Ajouter une colonne")} onClick={() => void addColumn()}>
          <Icon name="plus" size={16} />
        </button>
      )}
      {menu && (
        <Popover key={`${menu.key}-${menu.anchor.x}`} anchor={menu.anchor} onClose={closeMenu} width={240}>
          {columnMenu(menu.key)}
        </Popover>
      )}
      {rowMenu.render()}
    </div>
  );
}

export function ListView(props: ViewProps) {
  const openPage = useApp((s) => s.openPage);
  const rowMenu = useRowMenu(props);
  const { groups, closed, toggle } = useGroups(props);
  const line = (r: Row) => (
    <div key={r.page.id} className="db-list-row" onClick={() => openPage(r.page.id)} onContextMenu={rowMenu.onContextMenu(r)}>
      <span className="card-title">
        <InlinePageIcon icon={r.page.icon} />
        <CardTitle r={r} props={props} />
      </span>
      <CardProps r={r} props={props} skip={props.view.config.groupBy ?? undefined} />
      {rowMenu.more(r)}
    </div>
  );
  return (
    <div className="db-list">
      {groups.map((g) =>
        g.key === UNGROUPED ? (
          <Growing key={g.key} rows={g.rows}>
            {line}
          </Growing>
        ) : g.rows.length || g.key ? (
          <div key={g.key} className="db-list-group">
            <GroupHead g={g} props={props} closed={closed.has(g.key)} onToggle={() => toggle(g.key)} />
            {!closed.has(g.key) && <Growing rows={g.rows}>{line}</Growing>}
          </div>
        ) : null,
      )}
      <button className="db-add-row" onClick={() => props.addRow()}>
        {tl("+ Nouvelle ligne")}
      </button>
      {rowMenu.render()}
    </div>
  );
}

/** Couverture de la fiche, sinon la première image d'une colonne affichée. */
const coverOf = (r: Row, props: ViewProps): string | undefined =>
  r.page.coverFile ?? props.visible.filter((p) => p.type === "file").flatMap((p) => filesOf(r.values[p.id])).find(isImage)?.fileId;

export function GalleryView(props: ViewProps) {
  const openPage = useApp((s) => s.openPage);
  const rowMenu = useRowMenu(props);
  return (
    <div className="gallery">
      <Growing rows={props.rows}>
        {(r) => (
          <div key={r.page.id} className="gallery-card" onClick={() => openPage(r.page.id)} onContextMenu={rowMenu.onContextMenu(r)}>
            {rowMenu.more(r)}
            <div className="gallery-cover">{coverOf(r, props) ? <img src={fileUrl(coverOf(r, props)!)} alt="" /> : <span><PageIcon icon={r.page.icon} size={36} /></span>}</div>
            <div className="gallery-body">
              <div className="card-title">
                <CardTitle r={r} props={props} />
              </div>
              <CardProps r={r} props={props} />
            </div>
          </div>
        )}
      </Growing>
      <button className="gallery-card add" onClick={() => props.addRow()}>
        {tl("+ Nouvelle")}
      </button>
      {rowMenu.render()}
    </div>
  );
}

const WEEKDAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function CalendarView(props: ViewProps) {
  const openPage = useApp((s) => s.openPage);
  const rowMenu = useRowMenu(props);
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
                  onContextMenu={rowMenu.onContextMenu(r)}
                >
                  {displayTitle(r.page)}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      {rowMenu.render()}
    </div>
  );
}

export { TITLE };
