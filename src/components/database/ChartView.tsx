import { useMemo, useState } from "react";
import { t as tl } from "../../i18n";
import { chartData, chartGroup, chartKind, chartMeasure, chartShare, chartValue, slicePath, type Slice } from "./chart";
import type { ViewProps } from "./Views";

/** Vue Diagramme : barres ou camembert. Le tableau à côté donne les mêmes chiffres, sans dépendre des couleurs. */
export function ChartView({ db, view, rows, titles }: ViewProps) {
  const { config } = view;
  const [active, setActive] = useState<string | null>(null);
  const data = useMemo(() => chartData(db, rows, config, titles), [db, rows, config, titles]);
  const group = chartGroup(db, config, titles);
  const measure = chartMeasure(db, config, titles);
  const pie = chartKind(config) === "pie";
  const what = measure ? measure.name : tl("Nombre de lignes");

  if (!group) return <p className="muted small db-empty">{tl("Ajoute une propriété (Sélection, Date, Texte…) pour découper le diagramme.")}</p>;
  if (!data.slices.length || data.slices.every((s) => s.value === 0)) return <p className="muted small db-empty">{tl("Rien à afficher : aucune ligne n'a de valeur.")}</p>;

  const title = tl("{0} par {1}", what, group.name.toLowerCase());
  const hover = (s: Slice) => ({ onMouseEnter: () => setActive(s.key), onMouseLeave: () => setActive(null) });
  const look = (s: Slice) => `${s.color ? `chart-${s.color}` : "chart-accent"}${active === null ? "" : active === s.key ? " on" : " off"}`;

  return (
    <figure className="chart">
      <figcaption className="chart-title">{title}</figcaption>
      {pie ? <Pie slices={data.slices} total={data.total} title={title} look={look} hover={hover} value={(v) => chartValue(measure, v)} /> : <Bars slices={data.slices} title={title} look={look} hover={hover} value={(v) => chartValue(measure, v)} />}
      {data.dropped > 0 && <p className="muted small">{tl("Les totaux négatifs ne peuvent pas être montrés dans un camembert.")}</p>}
      {data.overlapping && <p className="muted small">{tl("Une ligne qui a plusieurs choix compte dans chacun d'eux.")}</p>}
    </figure>
  );
}

interface PartProps {
  slices: Slice[];
  title: string;
  look: (s: Slice) => string;
  hover: (s: Slice) => object;
  value: (v: number) => string;
}

function Bars({ slices, title, look, hover, value }: PartProps) {
  const max = Math.max(0, ...slices.map((s) => s.value));
  const min = Math.min(0, ...slices.map((s) => s.value));
  const width = max - min || 1;
  return (
    <table className="chart-bars" aria-label={title}>
      <tbody>
        {slices.map((s) => (
          <tr key={s.key} className={look(s)} title={`${s.label} : ${value(s.value)}`} {...hover(s)}>
            <th scope="row">{s.label}</th>
            <td>
              <span className="chart-track">
                <span className={`chart-bar${s.value < 0 ? " negative" : ""}`} style={{ marginLeft: `${((Math.min(0, s.value) - min) / width) * 100}%`, width: `${(Math.abs(s.value) / width) * 100}%` }} />
                <span className="chart-figure">{value(s.value)}</span>
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Pie({ slices, total, title, look, hover, value }: PartProps & { total: number }) {
  let turn = 0;
  return (
    <div className="chart-pie">
      <svg viewBox="-101 -101 202 202" role="img" aria-label={title}>
        {slices.map((s) => {
          const from = turn;
          turn += s.value / total;
          return (
            <path key={s.key} className={`chart-slice ${look(s)}`} d={slicePath(from, turn, 100)} {...hover(s)}>
              <title>{`${s.label} : ${value(s.value)} (${chartShare(s.value, total)})`}</title>
            </path>
          );
        })}
      </svg>
      <table className="chart-legend">
        <thead className="sr-only">
          <tr>
            <th>{tl("Nom")}</th>
            <th>{tl("Valeur")}</th>
            <th>{tl("Part")}</th>
          </tr>
        </thead>
        <tbody>
          {slices.map((s) => (
            <tr key={s.key} className={look(s)} {...hover(s)}>
              <th scope="row">
                <span className="chart-dot" />
                {s.label}
              </th>
              <td>{value(s.value)}</td>
              <td className="muted">{chartShare(s.value, total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{tl("Total")}</th>
            <td>{value(total)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
