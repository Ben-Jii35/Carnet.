import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Row } from "../../api/types";
import { useApp } from "../../stores/app";
import { locale, t } from "../../i18n";
import { toDateStr } from "../agenda/dates";
import { InlinePageIcon } from "../common/PageIcon";
import { axis, DAY_PX, drag, fromDay, spanOf, ticks, toDay, type Span } from "./timeline";
import { CardTitle, useRowMenu, type ViewProps } from "./Views";
import { useGrowing } from "./virtual";

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { ...o, timeZone: "UTC" });

/** Chronologie : une ligne par fiche, une barre du début à la fin. Glisser déplace, tirer un bord change la durée. */
export function TimelineView(props: ViewProps) {
  const { db, rows, view } = props;
  const openPage = useApp((s) => s.openPage);
  const rowMenu = useRowMenu(props);
  const dates = db.properties.filter((p) => p.type === "date");
  const startProp = dates.find((p) => p.id === view.config.dateProperty) ?? dates[0];
  const endProp = dates.find((p) => p.id === view.config.endProperty && p !== startProp);
  const scale = view.config.scale ?? "week";
  const px = DAY_PX[scale];
  const today = toDay(toDateStr(new Date()));
  const { shown, end } = useGrowing(rows.length);
  const scroller = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<{ id: string; span: Span } | null>(null);
  const moved = useRef(false);

  const spans = useMemo(() => new Map(rows.map((r) => [r.page.id, startProp ? spanOf(r.values[startProp.id], endProp && r.values[endProp.id]) : null])), [rows, startProp, endProp]);
  const range = useMemo(() => axis([...spans.values()].filter((s): s is Span => !!s), today, scale), [spans, today, scale]);
  const { top, bottom } = useMemo(() => ticks(range, scale), [range, scale]);
  const width = (range.end - range.start + 1) * px;

  // À l'ouverture et au changement d'échelle, aujourd'hui est au tiers de la vue.
  const first = useRef(range.start);
  first.current = range.start;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (today - first.current) * px - el.clientWidth / 3;
  }, [px, today]);
  useEffect(() => setLive(null), [rows]);

  if (!startProp) return <p className="muted pad">{t("Ajoute une propriété Date pour utiliser la chronologie.")}</p>;

  const save = (r: Row, s: Span) => props.setRowValues(r, { [startProp.id]: fromDay(s.start), ...(endProp && { [endProp.id]: fromDay(s.end) }) });
  const grab = (r: Row, span: Span, part: "move" | "start" | "end") => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const el = e.currentTarget;
    const from = e.clientX;
    let next = span;
    moved.current = false;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const by = Math.round((ev.clientX - from) / px);
      if (Math.abs(ev.clientX - from) > 3) moved.current = true;
      next = drag(span, part, by);
      setLive({ id: r.page.id, span: next });
    };
    const done = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", done);
      el.removeEventListener("pointercancel", done);
      if (ev.type === "pointerup" && (next.start !== span.start || next.end !== span.end)) save(r, next);
      else setLive(null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", done);
    el.addEventListener("pointercancel", done);
  };
  const long = fmt({ day: "numeric", month: "long", year: "numeric" });
  const spoken = (s: Span) => (s.end > s.start ? t("du {0} au {1}", long.format(new Date(s.start * 864e5)), long.format(new Date(s.end * 864e5))) : long.format(new Date(s.start * 864e5)));
  const topFmt = fmt(scale === "month" ? { year: "numeric" } : { month: "long", year: "numeric" });
  const bottomFmt = fmt(scale === "month" ? { month: "short" } : { day: "numeric" });

  return (
    <div className="timeline" ref={scroller}>
      <div className="tl-head">
        <div className="tl-name" />
        <div className="tl-axis" style={{ width }}>
          <div className="tl-ticks">
            {top.map((x) => (
              <span key={x.day} style={{ width: x.span * px }}>
                <b>{x.span * px > 60 && topFmt.format(x.date)}</b>
              </span>
            ))}
          </div>
          <div className="tl-ticks small">
            {bottom.map((x) => (
              <span key={x.day} className={x.day <= today && today < x.day + x.span ? "today" : undefined} style={{ width: x.span * px }}>
                {x.span * px > 18 && bottomFmt.format(x.date)}
              </span>
            ))}
          </div>
        </div>
      </div>
      {rows.slice(0, shown).map((r) => {
        const span = live?.id === r.page.id ? live.span : spans.get(r.page.id);
        const at = (x: number) => Math.floor((x / px)) + range.start;
        return (
          <div key={r.page.id} className="tl-row" onContextMenu={rowMenu.onContextMenu(r)}>
            <div className="tl-name">
              <button onClick={() => openPage(r.page.id)}>
                <InlinePageIcon icon={r.page.icon} />
                <CardTitle r={r} props={props} />
              </button>
            </div>
            <div
              className={`tl-track${span ? "" : " empty"}`}
              style={{ width }}
              title={span ? undefined : t("Clique pour donner une date à cette fiche")}
              onClick={(e) => {
                if (span || e.target !== e.currentTarget) return;
                const day = at(e.clientX - e.currentTarget.getBoundingClientRect().left);
                save(r, { start: day, end: day });
              }}
            >
              {span && (
                <div
                  className="tl-bar"
                  role="button"
                  tabIndex={0}
                  aria-label={`${props.titles.get(r.page.id) ?? ""}, ${spoken(span)}`}
                  title={spoken(span)}
                  style={{ left: (span.start - range.start) * px, width: Math.max(px * (span.end - span.start + 1), 8) }}
                  onPointerDown={grab(r, span, "move")}
                  onClick={() => !moved.current && openPage(r.page.id)}
                  onKeyDown={(e) => {
                    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                    if (e.key === "Enter") openPage(r.page.id);
                    if (!by) return;
                    e.preventDefault();
                    save(r, drag(span, e.shiftKey && endProp ? "end" : "move", by));
                  }}
                >
                  {endProp && <span className="tl-edge" onPointerDown={grab(r, span, "start")} onClick={(e) => e.stopPropagation()} />}
                  <span className="tl-label">{props.titles.get(r.page.id)}</span>
                  {endProp && <span className="tl-edge end" onPointerDown={grab(r, span, "end")} onClick={(e) => e.stopPropagation()} />}
                </div>
              )}
            </div>
          </div>
        );
      })}
      {shown < rows.length && <span ref={end} className="grow-end" />}
      <div className="tl-today" style={{ left: `calc(var(--tl-name) + ${(today - range.start + 0.5) * px}px)` }} />
      <button className="db-add-row" onClick={() => props.addRow({ [startProp.id]: fromDay(today) })}>
        {t("+ Nouvelle ligne")}
      </button>
      {rowMenu.render()}
    </div>
  );
}
