import { withShortcut } from "../../stores/shortcutKeys";
import type { Database, DbView, Filter, Sort, ViewConfig } from "../../api/types";
import { Icon } from "../common/Icon";
import { Popover, usePopover } from "../common/Popover";
import { filterOps, groupable, PERIODS, splittable, TITLE, valueType } from "./logic";
import { CHART_LABELS, chartGroup, chartKind, chartMeasure, chartMeasures, type ChartKind } from "./chart";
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
  db, view, titles, onConfig, onChart, onNewRow, onNewEnd, onTemplates, query, onQuery, embedded,
}: { db: Database; view: DbView; titles: Map<string, string>; onConfig: (c: ViewConfig) => void; onChart: (kind: ChartKind) => void; onNewRow: () => void; onNewEnd: () => void; onTemplates: () => void; query: string; onQuery: (q: string) => void; embedded?: boolean }) {
  const cfg = view.config;
  const filters = cfg.filters ?? [];
  const sorts = cfg.sorts ?? [];
  const fp = usePopover();
  const sp = usePopover();
  const gp = usePopover();
  const pp = usePopover();
  const isChart = view.type === "chart";
  const groupOpts = view.type === "board" ? groupable(db) : splittable(db, titles);
  const groupedBy = isChart ? chartGroup(db, cfg, titles)?.id : cfg.groupBy;
  const dateProps = db.properties.filter((p) => p.type === "date");

  return (
    <div className="db-toolbar">
      <button className={`tool-btn${filters.length ? " on" : ""}`} onClick={fp.open}>
        {tl("Filtrer")}{filters.length ? ` · ${filters.length}` : ""}
      </button>
      <button className={`tool-btn${sorts.length ? " on" : ""}`} onClick={sp.open}>
        {tl("Trier")}{sorts.length ? ` · ${sorts.length}` : ""}
      </button>
      {(view.type === "board" || view.type === "table" || view.type === "list" || isChart) && (
        <button className={`tool-btn${groupedBy ? " on" : ""}`} onClick={gp.open}>
          {view.type === "board" ? tl("Colonnes") : isChart ? tl("Découper") : tl("Grouper")}
          {groupedBy ? ` · ${propName(db, groupedBy)}` : ""}
        </button>
      )}
      {isChart && (
        <>
          <select
            className="tool-select"
            aria-label={tl("Valeur du diagramme")}
            value={chartMeasure(db, cfg, titles)?.id ?? ""}
            onChange={(e) => onConfig({ ...cfg, measure: e.target.value || null })}
          >
            <option value="">{tl("Nombre de lignes")}</option>
            {chartMeasures(db, titles).map((p) => (
              <option key={p.id} value={p.id}>
                {tl("Somme de {0}", p.name)}
              </option>
            ))}
          </select>
          <div className="segmented chart-kinds" role="group" aria-label={tl("Forme du diagramme")}>
            {(Object.keys(CHART_LABELS) as ChartKind[]).map((k) => (
              <button key={k} className={chartKind(cfg) === k ? "on" : ""} aria-pressed={chartKind(cfg) === k} onClick={() => chartKind(cfg) !== k && onChart(k)}>
                {CHART_LABELS[k]}
              </button>
            ))}
          </div>
        </>
      )}
      {view.type === "timeline" && dateProps.length > 0 && (
        <>
          <select className="tool-select" aria-label={tl("Date de début")} value={cfg.dateProperty ?? dateProps[0].id} onChange={(e) => onConfig({ ...cfg, dateProperty: e.target.value })}>
            {dateProps.map((p) => (
              <option key={p.id} value={p.id}>
                {tl("Début : {0}", p.name)}
              </option>
            ))}
          </select>
          <select
            className="tool-select"
            aria-label={tl("Date de fin")}
            value={dateProps.some((p) => p.id === cfg.endProperty) ? cfg.endProperty! : ""}
            onChange={(e) => (e.target.value === "+" ? onNewEnd() : onConfig({ ...cfg, endProperty: e.target.value || null }))}
          >
            <option value="">{tl("Sans date de fin")}</option>
            {dateProps
              .filter((p) => p.id !== (cfg.dateProperty ?? dateProps[0].id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {tl("Fin : {0}", p.name)}
                </option>
              ))}
            <option value="+">{tl("Ajouter une colonne « Fin »")}</option>
          </select>
          <select className="tool-select" aria-label={tl("Échelle")} value={cfg.scale ?? "week"} onChange={(e) => onConfig({ ...cfg, scale: e.target.value as ViewConfig["scale"] })}>
            <option value="day">{tl("Jours")}</option>
            <option value="week">{tl("Semaines")}</option>
            <option value="month">{tl("Mois")}</option>
          </select>
        </>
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
      {!isChart && (
        <button className="tool-btn" onClick={pp.open}>
          {tl("Propriétés")}
        </button>
      )}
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
      {!!db.templates?.length && !db.page.isLocked && (
        <button className="btn small primary new-from" title={tl("Nouvelle fiche depuis un modèle")} aria-label={tl("Nouvelle fiche depuis un modèle")} onClick={onTemplates}>
          <Icon name="chevronDown" size={14} />
        </button>
      )}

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
            {view.type !== "board" && !isChart && (
              <button className={`picker-row${!cfg.groupBy ? " on" : ""}`} onClick={() => onConfig({ ...cfg, groupBy: null })}>
                {tl("Aucun groupe")}
              </button>
            )}
            {groupOpts.length === 0 && <p className="muted small pad">{tl("Ajoute une propriété Sélection pour grouper.")}</p>}
            {groupOpts.map((p) => (
              <button key={p.id} className={`picker-row${groupedBy === p.id ? " on" : ""}`} onClick={() => onConfig({ ...cfg, groupBy: p.id })}>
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
