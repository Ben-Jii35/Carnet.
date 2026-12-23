import { withShortcut } from "../../stores/shortcutKeys";
import type { Database, DbView, Filter, Sort, ViewConfig } from "../../api/types";
import { Popover, usePopover } from "../common/Popover";
import { filterOps, groupable, PERIODS, TITLE, valueType } from "./logic";
import { t as tl } from "../../i18n";

const propName = (db: Database, id: string) => (id === TITLE ? tl("Nom") : db.properties.find((p) => p.id === id)?.name ?? "?");

function PropSelect({ db, value, onChange, filter }: { db: Database; value: string; onChange: (v: string) => void; filter?: (t: string) => boolean }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value={TITLE}>{tl("Nom")}</option>
      {db.properties
        .filter((p) => !filter || filter(p.type))
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </select>
  );
}

function FilterRow({ db, f, onChange, onRemove }: { db: Database; f: Filter; onChange: (f: Filter) => void; onRemove: () => void }) {
  const typed = (id: string) => {
    const p = db.properties.find((x) => x.id === id);
    return p && { ...p, type: valueType(db, p) };
  };
  const prop = typed(f.propertyId);
  const ops = filterOps(prop);
  const op = ops.find((o) => o.op === f.op) ?? ops[0];
  return (
    <div className="filter-row">
      <PropSelect db={db} value={f.propertyId} onChange={(propertyId) => onChange({ propertyId, op: filterOps(typed(propertyId))[0].op })} />
      <select value={op.op} onChange={(e) => onChange({ ...f, op: e.target.value, ...((f.op === "within") !== (e.target.value === "within") && { value: e.target.value === "within" ? PERIODS[0].id : "" }) })}>
        {ops.map((o) => (
          <option key={o.op} value={o.op}>
            {o.label}
          </option>
        ))}
      </select>
      {op.needsValue &&
        (prop?.type === "select" || prop?.type === "multi_select" ? (
          <select value={String(f.value ?? "")} onChange={(e) => onChange({ ...f, op: op.op, value: e.target.value })}>
            <option value="">…</option>
            {(prop.options.choices ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : op.op === "within" ? (
          <select value={String(f.value ?? "")} aria-label={tl("Période")} onChange={(e) => onChange({ ...f, value: e.target.value })}>
            {PERIODS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            type={prop?.type === "number" ? "number" : prop?.type === "date" ? "date" : "text"}
            defaultValue={String(f.value ?? "")}
            placeholder={tl("Valeur")}
            onChange={(e) => onChange({ ...f, op: op.op, value: e.target.value })}
          />
        ))}
      <button className="icon-btn small" title={tl("Retirer")} onClick={onRemove}>
        ×
      </button>
    </div>
  );
}

export function Toolbar({
  db, view, onConfig, onNewRow, query, onQuery, embedded,
}: { db: Database; view: DbView; onConfig: (c: ViewConfig) => void; onNewRow: () => void; query: string; onQuery: (q: string) => void; embedded?: boolean }) {
  const cfg = view.config;
  const filters = cfg.filters ?? [];
  const sorts = cfg.sorts ?? [];
  const fp = usePopover();
  const sp = usePopover();
  const gp = usePopover();
  const pp = usePopover();
  const groupOpts = groupable(db);
  const dateProps = db.properties.filter((p) => p.type === "date");

  return (
    <div className="db-toolbar">
      <button className={`tool-btn${filters.length ? " on" : ""}`} onClick={fp.open}>
        {tl("Filtrer")}{filters.length ? ` · ${filters.length}` : ""}
      </button>
      <button className={`tool-btn${sorts.length ? " on" : ""}`} onClick={sp.open}>
        {tl("Trier")}{sorts.length ? ` · ${sorts.length}` : ""}
      </button>
      {(view.type === "board" || view.type === "table" || view.type === "list") && (
        <button className={`tool-btn${cfg.groupBy ? " on" : ""}`} onClick={gp.open}>
          {view.type === "board" ? tl("Colonnes") : tl("Grouper")}
          {cfg.groupBy ? ` · ${propName(db, cfg.groupBy)}` : ""}
        </button>
      )}
      {view.type === "calendar" && (
        <select
          className="tool-select"
          value={cfg.dateProperty ?? dateProps[0]?.id ?? ""}
          onChange={(e) => onConfig({ ...cfg, dateProperty: e.target.value })}
        >
          {dateProps.length === 0 && <option value="">{tl("Aucune propriété date")}</option>}
          {dateProps.map((p) => (
            <option key={p.id} value={p.id}>
              {tl("Par")} {p.name}
            </option>
          ))}
        </select>
      )}
      <button className="tool-btn" onClick={pp.open}>
        {tl("Propriétés")}
      </button>
      <span className="grow" />
      <input
        className="db-search"
        type="search"
        placeholder={embedded ? tl("Rechercher…") : withShortcut(tl("Rechercher…"), "find")}
        aria-label={tl("Rechercher dans la base")}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onQuery("")}
      />
      <button className="btn small primary" onClick={onNewRow}>
        {tl("Nouvelle ligne")}
      </button>

      {fp.anchor && (
        <Popover anchor={fp.anchor} onClose={fp.close} width={480}>
          <div className="stack pad-s">
            {filters.length === 0 && <p className="muted small">{tl("Aucun filtre : toutes les lignes sont affichées.")}</p>}
            {filters.length > 1 && (
              <select className="filter-match" aria-label={tl("Lignes affichées")} value={cfg.match ?? "all"} onChange={(e) => onConfig({ ...cfg, match: e.target.value as ViewConfig["match"] })}>
                <option value="all">{tl("Lignes qui passent tous les filtres")}</option>
                <option value="any">{tl("Lignes qui passent au moins un filtre")}</option>
              </select>
            )}
            {filters.map((f, i) => (
              <FilterRow
                key={i}
                db={db}
                f={f}
                onChange={(nf) => onConfig({ ...cfg, filters: filters.map((x, j) => (j === i ? nf : x)) })}
                onRemove={() => onConfig({ ...cfg, filters: filters.filter((_, j) => j !== i) })}
              />
            ))}
            <button className="btn small ghost" onClick={() => onConfig({ ...cfg, filters: [...filters, { propertyId: TITLE, op: "contains", value: "" }] })}>
              {tl("+ Ajouter un filtre")}
            </button>
          </div>
        </Popover>
      )}
      {sp.anchor && (
        <Popover anchor={sp.anchor} onClose={sp.close} width={360}>
          <div className="stack pad-s">
            {sorts.map((s, i) => (
              <div key={i} className="filter-row">
                <PropSelect db={db} value={s.propertyId} onChange={(propertyId) => onConfig({ ...cfg, sorts: sorts.map((x, j) => (j === i ? { ...x, propertyId } : x)) })} />
                <select
                  value={s.direction}
                  onChange={(e) => onConfig({ ...cfg, sorts: sorts.map((x, j) => (j === i ? { ...x, direction: e.target.value as Sort["direction"] } : x)) })}
                >
                  <option value="asc">{tl("Croissant")}</option>
                  <option value="desc">{tl("Décroissant")}</option>
                </select>
                <button className="icon-btn small" onClick={() => onConfig({ ...cfg, sorts: sorts.filter((_, j) => j !== i) })}>
                  ×
                </button>
              </div>
            ))}
            <button className="btn small ghost" onClick={() => onConfig({ ...cfg, sorts: [...sorts, { propertyId: TITLE, direction: "asc" }] })}>
              {tl("+ Ajouter un tri")}
            </button>
          </div>
        </Popover>
      )}
      {gp.anchor && (
        <Popover anchor={gp.anchor} onClose={gp.close} width={240}>
          <div className="picker">
            {view.type !== "board" && (
              <button className={`picker-row${!cfg.groupBy ? " on" : ""}`} onClick={() => onConfig({ ...cfg, groupBy: null })}>
                {tl("Aucun groupe")}
              </button>
            )}
            {groupOpts.length === 0 && <p className="muted small pad">{tl("Ajoute une propriété Sélection pour grouper.")}</p>}
            {groupOpts.map((p) => (
              <button key={p.id} className={`picker-row${cfg.groupBy === p.id ? " on" : ""}`} onClick={() => onConfig({ ...cfg, groupBy: p.id })}>
                {p.name}
              </button>
            ))}
          </div>
        </Popover>
      )}
      {pp.anchor && (
        <Popover anchor={pp.anchor} onClose={pp.close} width={240}>
          <div className="picker">
            {db.properties.map((p) => {
              const hidden = (cfg.hidden ?? []).includes(p.id);
              return (
                <label key={p.id} className="picker-row">
                  <input
                    type="checkbox"
                    checked={!hidden}
                    onChange={() =>
                      onConfig({ ...cfg, hidden: hidden ? (cfg.hidden ?? []).filter((x) => x !== p.id) : [...(cfg.hidden ?? []), p.id] })
                    }
                  />
                  {p.name}
                </label>
              );
            })}
          </div>
        </Popover>
      )}
    </div>
  );
}
