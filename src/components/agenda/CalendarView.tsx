import { ColorDots } from "../common/ColorDots";
import { open, save } from "@tauri-apps/plugin-dialog";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from "react";
import { api } from "../../api";
import type { Calendar, Occurrence, Property, Task } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { agendaRange, dbDatesChoice, moveRowDate, setDbDates, useDbDates } from "../../stores/dbDates";
import { refreshSubscriptions } from "../../stores/subscriptions";
import { displayTitle } from "../../stores/tree";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon } from "../common/Icon";
import { Confirm } from "../common/Modal";
import { askText } from "../common/prompt";
import {
  addDays,
  dayLabel,
  hasTime,
  layoutDay,
  monthGrid,
  monthLabel,
  parseLocal,
  sameDay,
  startOfDay,
  startOfWeek,
  timeLabel,
  toDateStr,
  toDateTimeStr,
  WEEKDAYS_SHORT,
  weekLabel,
} from "./dates";
import { isLong, lanesOn, layoutBars, onDay, type Bar } from "./bars";
import { EventDialog, type EventTarget } from "./EventDialog";
import { reschedule } from "./reschedule";
import { TaskCheck, TaskDetail } from "./TasksView";
import { journalTitles } from "../home/format";
import { t as tl } from "../../i18n";

const HOUR_PX = 44;
const DRAG = "application/x-carnet-agenda";

type Mode = "month" | "week" | "day";
interface Item {
  key: string;
  occ?: Occurrence;
  task?: Task;
  start: Date;
  end: Date;
  allDay: boolean;
}

function itemsFor(occs: Occurrence[], tasks: Task[]): Item[] {
  const out: Item[] = occs.map((o, i) => ({
    key: `${o.eventId}-${o.start}-${i}`,
    occ: o,
    start: parseLocal(o.start),
    end: parseLocal(o.end),
    allDay: o.allDay,
  }));
  for (const t of tasks) {
    if (!t.due) continue;
    const s = parseLocal(t.due);
    const timed = hasTime(t.due);
    out.push({ key: `t-${t.id}`, task: t, start: s, end: timed ? new Date(s.getTime() + 30 * 60_000) : addDays(s, 1), allDay: !timed });
  }
  return out;
}

function startDrag(e: DragEvent, it: Item) {
  e.dataTransfer.setData(DRAG, JSON.stringify(it.task ? { task: it.task.id } : { event: it.occ!.eventId, start: it.occ!.start }));
  e.dataTransfer.effectAllowed = "move";
}

const draggable = (it: Item) => !!it.task || (!!it.occ && !it.occ.readOnly);

/** Heure courte pour la vue mois : « 10h », « 14h30 ». */
const shortTime = (d: Date) => `${d.getHours()}h${d.getMinutes() ? String(d.getMinutes()).padStart(2, "0") : ""}`;

/** Un élément du calendrier s'ouvre au clic, ou au clavier avec Entrée ou Espace. */
const opens = (it: Item, onOpen: (it: Item) => void) => ({
  role: "button",
  tabIndex: 0,
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    onOpen(it);
  },
});

/** Ce que lit un lecteur d'écran : titre, jour et heures. */
const spoken = (it: Item) => {
  const day = dayLabel(it.start);
  const last = it.allDay ? addDays(it.end, -1) : it.end;
  const until = sameDay(it.start, last) ? "" : ` – ${dayLabel(last)}`;
  return [it.task?.title ?? it.occ!.title, `${day}${until}`, it.allDay ? "" : it.task ? timeLabel(it.start) : `${timeLabel(it.start)} – ${timeLabel(it.end)}`].filter(Boolean).join(", ");
};

function Chip({ it, onOpen, compact }: { it: Item; onOpen: (it: Item) => void; compact?: boolean }) {
  if (it.task) {
    return (
      <div
        className={`cal-chip task${it.task.done ? " is-done" : ""}`}
        draggable
        onDragStart={(e) => startDrag(e, it)}
        onClick={(e) => {
          e.stopPropagation();
          onOpen(it);
        }}
        title={it.task.title}
      >
        <TaskCheck task={it.task} />
        <span className="cal-chip-title" aria-label={spoken(it)} {...opens(it, onOpen)}>
          {!it.allDay && !compact && <span className="cal-time">{shortTime(it.start)} </span>}
          {it.task.title}
        </span>
      </div>
    );
  }
  const o = it.occ!;
  return (
    <div
      className={`cal-chip${o.allDay ? " allday" : ""}`}
      style={{ ["--cal" as string]: o.color }}
      draggable={draggable(it)}
      onDragStart={(e) => startDrag(e, it)}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(it);
      }}
      title={`${o.title}${o.location ? ` — ${o.location}` : ""}`}
      aria-label={spoken(it)}
      {...opens(it, onOpen)}
    >
      {!o.allDay && <span className="cal-dot" />}
      {o.row && <Icon name="table" size={11} />}
      <span className="cal-chip-title">
        {!o.allDay && !compact && <span className="cal-time">{timeLabel(it.start)} </span>}
        {o.title}
      </span>
    </div>
  );
}

/** Événements de plusieurs jours : une seule barre par semaine, posée sur les cases. */
function Bars({ bars, days, onOpen }: { bars: Bar<Item>[]; days: number; onOpen: (it: Item) => void }) {
  return bars.map((b) => {
    const o = b.item.occ!;
    return (
      <div
        key={b.item.key}
        className={`cal-bar${b.starts ? " starts" : ""}${b.ends ? " ends" : ""}`}
        style={{ ["--cal" as string]: o.color, ["--lane" as string]: b.lane, ["--from" as string]: b.from / days, ["--span" as string]: b.span / days }}
        draggable={draggable(b.item)}
        onDragStart={(e) => startDrag(e, b.item)}
        onClick={() => onOpen(b.item)}
        title={`${o.title}${o.location ? ` — ${o.location}` : ""}`}
        aria-label={spoken(b.item)}
        {...opens(b.item, onOpen)}
      >
        {o.title}
      </div>
    );
  });
}

function MonthView(props: {
  anchor: Date;
  items: Item[];
  onOpen: (it: Item) => void;
  onNew: (day: Date) => void;
  onDrop: (e: DragEvent, day: Date, time: number | null) => void;
  onShowWeek: (day: Date) => void;
}) {
  const { anchor, items, onOpen, onNew, onDrop, onShowWeek } = props;
  const days = monthGrid(anchor.getFullYear(), anchor.getMonth());
  const today = new Date();
  const [over, setOver] = useState<string | null>(null);
  const MAX = 3;
  // Notes du jour existantes : un petit bouton dans la case ouvre la note.
  const pages = useApp((st) => st.pages);
  const openPage = useApp((st) => st.openPage);
  const journals = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of pages) if (p.trashedAt === null && p.kind === "document") m.set(p.title, p.id);
    return m;
  }, [pages]);
  /** Jour sous la souris : la barre d'un long événement cache les cases, on se fie à la position. */
  const dayAt = (e: DragEvent<HTMLElement>, week: Date[]) => {
    const r = e.currentTarget.getBoundingClientRect();
    return week[Math.max(0, Math.min(6, Math.floor(((e.clientX - r.left) / r.width) * 7)))];
  };
  return (
    <div className="cal-month">
      <div className="cal-weekdays">
        {WEEKDAYS_SHORT.map((w) => (
          <div key={w} className="cal-weekday">
            {w}
          </div>
        ))}
      </div>
      {[0, 1, 2, 3, 4, 5].map((n) => {
        const week = days.slice(n * 7, n * 7 + 7);
        const bars = layoutBars(items, week);
        const cells = week.map((d) =>
          items
            .filter((it) => !isLong(it) && onDay(it, d))
            .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime()),
        );
        // Une case trop pleine garde sa dernière ligne pour « N de plus » : la barre de cette ligne s'efface.
        const full = cells.some((c, i) => lanesOn(bars, i) + c.length > MAX);
        const shown = bars.filter((b) => b.lane < (full ? MAX - 1 : MAX));
        return (
          <div
            key={toDateStr(week[0])}
            className="cal-month-week"
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG)) return;
              e.preventDefault();
              setOver(toDateStr(dayAt(e, week)));
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              setOver(null);
              onDrop(e, dayAt(e, week), null);
            }}
          >
            {week.map((d, i) => {
              const key = toDateStr(d);
              const lanes = lanesOn(shown, i);
              const total = lanesOn(bars, i) + cells[i].length;
              const visible = cells[i].slice(0, Math.max(0, (total > MAX ? MAX - 1 : MAX) - lanes));
              const covers = (b: Bar<Item>) => b.from <= i && i < b.from + b.span;
              const hidden = cells[i].length - visible.length + bars.filter(covers).length - shown.filter(covers).length;
              return (
                <div
                  key={key}
                  className={`cal-cell${d.getMonth() !== anchor.getMonth() ? " other" : ""}${sameDay(d, today) ? " today" : ""}${over === key ? " drop" : ""}`}
                  onDoubleClick={() => onNew(d)}
                >
                  <button className="cal-daynum" title={dayLabel(d)} onClick={() => onShowWeek(d)}>
                    {d.getDate()}
                  </button>
                  {journalTitles(d).some((x) => journals.has(x)) && (
                    <button className="cal-journal" title={tl("Ouvrir la note du jour")} onClick={() => openPage(journalTitles(d).map((x) => journals.get(x)).find(Boolean)!)}>
                      <Icon name="pen" size={12} />
                    </button>
                  )}
                  <div className="cal-cell-items" style={{ ["--lanes" as string]: lanes }}>
                    {visible.map((it) => (
                      <Chip key={it.key} it={it} onOpen={onOpen} />
                    ))}
                    {hidden > 0 && (
                      <button className="cal-more" onClick={() => onShowWeek(d)}>
                        {hidden} {tl("de plus")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <Bars bars={shown} days={7} onOpen={onOpen} />
          </div>
        );
      })}
    </div>
  );
}

/** Grille horaire : sept jours, ou un seul avec `single`. */
function WeekView(props: {
  anchor: Date;
  single?: boolean;
  items: Item[];
  onOpen: (it: Item) => void;
  onNewAt: (start: Date, allDay: boolean) => void;
  onDrop: (e: DragEvent, day: Date, minutes: number | null) => void;
  onResize: (it: Item, end: Date) => void;
  onShowDay?: (day: Date) => void;
}) {
  const { anchor, single, items, onOpen, onNewAt, onDrop, onResize, onShowDay } = props;
  // Bord du bas tiré à la souris : nouvelle fin, pas encore enregistrée.
  const [resizing, setResizing] = useState<{ key: string; end: Date } | null>(null);
  const days = single ? [anchor] : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor), i));
  const scroller = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(new Date());
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 7 * HOUR_PX - 10; // l'heure est centrée sur sa ligne : on la garde entière
  }, []);
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const minutesAt = (e: { clientY: number; currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const m = ((e.clientY - r.top) / HOUR_PX) * 60;
    return Math.max(0, Math.min(23 * 60 + 45, Math.floor(m / 15) * 15));
  };

  // Un seul jour affiché : chaque événement y tient déjà sur une ligne.
  const allDay = items.filter((it) => it.allDay);
  const bars = single ? [] : layoutBars(allDay, days);

  return (
    <div className="cal-week" style={{ ["--days" as string]: days.length }}>
      <div className="cal-week-head">
        <div className="cal-gutter" />
        {days.map((d) => (
          <div key={d.toISOString()} className={`cal-week-day${sameDay(d, now) ? " today" : ""}`}>
            {onShowDay ? (
              <button title={dayLabel(d)} onClick={() => onShowDay(d)}>
                {WEEKDAYS_SHORT[(d.getDay() + 6) % 7]} <strong>{d.getDate()}</strong>
              </button>
            ) : (
              <>
                {WEEKDAYS_SHORT[(d.getDay() + 6) % 7]} <strong>{d.getDate()}</strong>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="cal-week-allday">
        <div className="cal-gutter small muted">{tl("journée")}</div>
        {days.map((d, i) => (
          <div
            key={d.toISOString()}
            className="cal-allday-cell"
            style={{ ["--lanes" as string]: lanesOn(bars, i) }}
            onDoubleClick={() => onNewAt(d, true)}
            onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
            onDrop={(e) => onDrop(e, d, null)}
          >
            {allDay
              .filter((it) => (single || !isLong(it)) && onDay(it, d))
              .map((it) => (
                <Chip key={it.key} it={it} onOpen={onOpen} compact />
              ))}
          </div>
        ))}
        {bars.length > 0 && (
          <div
            className="cal-allday-bars"
            onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
            onDrop={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              onDrop(e, days[Math.max(0, Math.min(6, Math.floor(((e.clientX - r.left) / r.width) * 7)))], null);
            }}
          >
            <Bars bars={bars} days={7} onOpen={onOpen} />
          </div>
        )}
      </div>
      <div className="cal-week-scroll" ref={scroller}>
        <div className="cal-week-grid" style={{ height: 24 * HOUR_PX }}>
          <div className="cal-gutter">
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="cal-hour-label" style={{ top: h * HOUR_PX }}>
                {h > 0 ? `${String(h).padStart(2, "0")}:00` : ""}
              </div>
            ))}
          </div>
          {days.map((d) => {
            const next = addDays(d, 1);
            const timed = items
              .filter((it) => !it.allDay && it.start < next && it.end > d)
              .map((it) => ({ ...it, start: it.start < d ? d : it.start, end: it.end > next ? next : it.end, endsHere: it.end <= next }));
            const endAt = (e: PointerEvent<HTMLElement>, start: Date) => {
              const y = e.clientY - e.currentTarget.closest(".cal-day-col")!.getBoundingClientRect().top;
              const first = (start.getTime() - d.getTime()) / 60_000 + 15;
              const end = new Date(d);
              end.setMinutes(Math.max(first, Math.min(24 * 60, Math.round(((y / HOUR_PX) * 60) / 15) * 15)));
              return end;
            };
            return (
              <div
                key={d.toISOString()}
                className="cal-day-col"
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const s = new Date(d);
                  s.setMinutes(Math.floor(minutesAt(e) / 30) * 30);
                  onNewAt(s, false);
                }}
                onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
                onDrop={(e) => onDrop(e, d, minutesAt(e))}
              >
                {layoutDay(timed).map((it) => {
                  const top = ((it.start.getTime() - d.getTime()) / 60_000) * (HOUR_PX / 60);
                  const end = resizing?.key === it.key ? resizing.end : it.end;
                  const h = Math.max(18, ((end.getTime() - it.start.getTime()) / 60_000) * (HOUR_PX / 60) - 2);
                  const o = it.occ;
                  return (
                    <div
                      key={it.key}
                      className={`cal-block${it.task ? " task" : ""}${it.task?.done ? " is-done" : ""}`}
                      style={{
                        top,
                        height: h,
                        left: `calc(${(it.col / it.cols) * 100}% + 2px)`,
                        width: `calc(${100 / it.cols}% - 4px)`,
                        ["--cal" as string]: o?.color ?? "var(--fg-muted)",
                      }}
                      draggable={draggable(it)}
                      onDragStart={(e) => startDrag(e, it)}
                      onClick={() => onOpen(it)}
                      title={o ? `${o.title}${o.location ? ` — ${o.location}` : ""}` : it.task!.title}
                    >
                      {it.task && <TaskCheck task={it.task} />}
                      <span className="cal-block-title" aria-label={spoken(it)} {...opens(it, onOpen)}>{o ? o.title : it.task!.title}</span>
                      {h > 30 && (
                        <span className="cal-block-time">
                          {timeLabel(it.start)}
                          {o && ` – ${timeLabel(end)}`}
                          {o?.location ? ` · ${o.location}` : ""}
                        </span>
                      )}
                      {o && !o.readOnly && it.endsHere && (
                        <span
                          className="cal-resize"
                          title={tl("Tirer pour changer la durée")}
                          // Le bloc se déplace par glisser-déposer : il ne doit pas partir avec son bord.
                          draggable
                          onDragStart={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setResizing({ key: it.key, end: it.end });
                          }}
                          onPointerMove={(e) => resizing?.key === it.key && setResizing({ key: it.key, end: endAt(e, it.start) })}
                          onPointerUp={() => {
                            if (resizing?.key === it.key && resizing.end.getTime() !== it.end.getTime()) onResize(it, resizing.end);
                            setResizing(null);
                          }}
                          onPointerCancel={() => setResizing(null)}
                        />
                      )}
                    </div>
                  );
                })}
                {sameDay(d, now) && <div className="cal-now" style={{ top: (now.getHours() * 60 + now.getMinutes()) * (HOUR_PX / 60) }} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CalendarsPanel({ open: shown, showTasks, setShowTasks }: { open: boolean; showTasks: boolean; setShowTasks: (v: boolean) => void }) {
  const { calendars, loadCalendars, loadTasks, bumpEvents } = useAgenda();
  const { fail, toast } = useApp();
  const [menu, setMenu] = useState<{ x: number; y: number; cal: Calendar } | null>(null);
  const [colorFor, setColorFor] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Calendar | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const update = async (c: Calendar, patch: Partial<Pick<Calendar, "name" | "color" | "visible">>) => {
    const n = { name: c.name, color: c.color, visible: c.visible, ...patch };
    try {
      await api.calendarUpdate(c.id, n.name, n.color, n.visible);
      await loadCalendars();
      bumpEvents();
    } catch (e) {
      fail(e);
    }
  };

  const exportIcs = async (ids: string[], includeTasks: boolean, name: string) => {
    const dest = await save({ title: tl("Exporter en iCalendar"), defaultPath: `${name}.ics`, filters: [{ name: "iCalendar", extensions: ["ics"] }] });
    if (!dest) return;
    try {
      await api.icsExport(dest, ids, includeTasks);
      toast(tl("Calendrier exporté"));
    } catch (e) {
      fail(e);
    }
  };

  const importIcs = async () => {
    const picked = await open({ multiple: false, title: tl("Importer un calendrier"), filters: [{ name: "iCalendar", extensions: ["ics", "ical", "ifb", "icalendar"] }] });
    if (typeof picked !== "string") return;
    try {
      const r = await api.icsImport(picked);
      await Promise.all([loadCalendars(), loadTasks()]);
      bumpEvents();
      toast(tl("{0} événement(s) et {1} tâche(s) importés", r.events, r.tasks));
    } catch (e) {
      fail(e);
    }
  };

  const subscribe = async () => {
    const url = await askText({
      title: tl("S'abonner à un calendrier"),
      label: tl("Adresse du calendrier (.ics ou webcal://)"),
      placeholder: "https://… ou webcal://…",
      confirmLabel: tl("S'abonner"),
    });
    if (!url?.trim()) return;
    setBusy("subscribe");
    try {
      const c = await api.icsSubscribe(url.trim(), null);
      await loadCalendars();
      bumpEvents();
      toast(tl("Abonné à « {0} » ({1} événement(s))", c.name, c.eventCount));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const refresh = async (c: Calendar) => {
    setBusy(c.id);
    try {
      await api.icsRefresh(c.id);
      await loadCalendars();
      bumpEvents();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const menuItems = (c: Calendar): MenuItem[] => [
    {
      icon: "rename",
      label: tl("Renommer…"),
      onClick: async () => {
        const n = await askText({ title: tl("Renommer le calendrier"), initial: c.name, confirmLabel: tl("Renommer") });
        if (n?.trim()) update(c, { name: n.trim() });
      },
    },
    { icon: "palette", label: tl("Couleur…"), onClick: () => setColorFor(c.id) },
    ...(c.source === "subscription" ? [{ icon: "refresh" as const, label: tl("Actualiser maintenant"), onClick: () => refresh(c) }] : []),
    { icon: "upload", label: tl("Exporter en .ics…"), onClick: () => exportIcs([c.id], false, c.name) },
    { icon: "trash", label: tl("Supprimer…"), danger: true, onClick: () => setDeleting(c) },
  ];

  return (
    <aside id="cal-side" className={`cal-side${shown ? " open" : ""}`}>
      <h4 className="side-heading">{tl("Calendriers")}</h4>
      {calendars.map((c) => (
        <div key={c.id}>
          <div className="cal-row">
            <label className="cal-toggle" title={c.visible ? tl("Masquer") : tl("Afficher")}>
              <input type="checkbox" checked={c.visible} onChange={(e) => update(c, { visible: e.target.checked })} />
              <span className="cal-swatch" style={{ ["--cal" as string]: c.color }}>
                {c.visible && <Icon name="check" size={11} />}
              </span>
              <span className="cal-name">{c.name}</span>
            </label>
            {c.source === "subscription" && (
              <button className={`icon-btn tiny${busy === c.id ? " spin" : ""}`} title={tl("Actualiser l'abonnement")} onClick={() => refresh(c)}>
                <Icon name="refresh" size={13} />
              </button>
            )}
            <button className="icon-btn tiny" title={tl("Options")} onClick={(e) => setMenu({ x: e.clientX - 160, y: e.clientY + 6, cal: c })}>
              <Icon name="more" size={14} />
            </button>
          </div>
          {colorFor === c.id && (
            <div className="swatches">
              <ColorDots color={c.color} onColor={(color) => update(c, { color })} />
            </div>
          )}
          {c.source === "subscription" && c.url && <p className="cal-url" title={c.url}>{c.url.replace(/^https?:\/\//, "")}</p>}
        </div>
      ))}
      <label className="check cal-tasks-toggle">
        <input type="checkbox" checked={showTasks} onChange={(e) => setShowTasks(e.target.checked)} /> {tl("Afficher les tâches")}
      </label>
      <DatabaseDates />
      <div className="cal-side-actions">
        <button
          className="side-btn"
          onClick={async () => {
            const n = await askText({ title: tl("Nouveau calendrier"), label: tl("Nom"), confirmLabel: tl("Créer") });
            if (!n?.trim()) return;
            await api.calendarCreate(n.trim()).catch(fail);
            loadCalendars();
          }}
        >
          <Icon name="plus" className="ico" /> {tl("Nouveau calendrier")}
        </button>
        <button className="side-btn" onClick={importIcs}>
          <Icon name="upload" className="ico" /> {tl("Importer un fichier .ics…")}
        </button>
        <button className="side-btn" onClick={subscribe} disabled={busy === "subscribe"}>
          <Icon name="link" className="ico" /> {busy === "subscribe" ? tl("Abonnement…") : tl("S'abonner par adresse…")}
        </button>
        <button className="side-btn" onClick={() => exportIcs([], true, "Carnet")}>
          <Icon name="download" className="ico" /> {tl("Tout exporter en .ics…")}
        </button>
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.cal)} onClose={() => setMenu(null)} />}
      {deleting && (
        <Confirm
          title={tl("Supprimer le calendrier")}
          message={
            <p>
              {tl("« {0} » et ses {1} événement(s) seront supprimés. Les tâches ne sont pas touchées.", deleting.name, deleting.eventCount)}
            </p>
          }
          confirmLabel={tl("Supprimer")}
          danger
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            const id = deleting.id;
            setDeleting(null);
            await api.calendarDelete(id).catch(fail);
            await loadCalendars();
            bumpEvents();
          }}
        />
      )}
    </aside>
  );
}

/** Interrupteur « Dates de mes bases », coupé par défaut, et les colonnes à montrer. */
function DatabaseDates() {
  useDbDates((s) => s.choice);
  const { on, hidden } = dbDatesChoice();
  const pages = useApp((s) => s.pages);
  const [columns, setColumns] = useState<Property[] | null>(null);
  useEffect(() => {
    if (on) api.dbDateColumns().then(setColumns).catch(useApp.getState().fail);
  }, [on]);
  return (
    <>
      <label className="check cal-bases-toggle" title={tl("Montre les dates de tes bases dans le calendrier, l'accueil et les rappels")}>
        <input type="checkbox" checked={on} onChange={(e) => setDbDates({ on: e.target.checked })} /> {tl("Dates de mes bases")}
      </label>
      {on && columns?.length === 0 && <p className="muted small cal-base">{tl("Aucune base n'a de colonne de date.")}</p>}
      {on &&
        columns?.map((c) => (
          <label key={c.id} className="check small cal-base">
            <input
              type="checkbox"
              checked={!hidden.includes(c.id)}
              onChange={(e) => setDbDates({ hidden: e.target.checked ? hidden.filter((x) => x !== c.id) : [...hidden, c.id] })}
            />
            <span>
              {displayTitle(pages.find((p) => p.id === c.databaseId))} · {c.name}
            </span>
          </label>
        ))}
    </>
  );
}

export function CalendarView() {
  const { calendars, tasks, eventsVersion, loadCalendars, loadTasks, updateTask } = useAgenda();
  const { fail } = useApp();
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem("carnet.calMode") as Mode) || "month");
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [occs, setOccs] = useState<Occurrence[]>([]);
  const [dialog, setDialog] = useState<EventTarget | null>(null);
  // Fenêtre étroite : la liste des calendriers s'ouvre par-dessus, avec un bouton.
  const [sideOpen, setSideOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState<string | null>(null);
  const [showTasks, setShowTasksState] = useState(() => localStorage.getItem("carnet.calTasks") !== "0");
  const setShowTasks = (v: boolean) => {
    localStorage.setItem("carnet.calTasks", v ? "1" : "0");
    setShowTasksState(v);
  };

  // Événement choisi dans la recherche : on va à sa date et on l'ouvre.
  const view = useApp((s) => s.view);
  useEffect(() => {
    if (view.kind !== "calendar" || !view.event) return;
    setAnchor(startOfDay(parseLocal(view.event.start)));
    setDialog({ mode: "edit", eventId: view.event.id, occurrence: view.event.start });
  }, [view]);

  useEffect(() => {
    localStorage.setItem("carnet.calMode", mode);
  }, [mode]);

  const [from, to] = useMemo(() => {
    if (mode === "day") return [anchor, addDays(anchor, 1)];
    if (mode === "week") {
      const m = startOfWeek(anchor);
      return [m, addDays(m, 7)];
    }
    const g = monthGrid(anchor.getFullYear(), anchor.getMonth());
    return [g[0], addDays(g[41], 1)];
  }, [mode, anchor]);

  useEffect(() => {
    loadTasks();
    void loadCalendars().then(refreshSubscriptions);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    agendaRange(toDateStr(from), toDateStr(to))
      .then((r) => alive && setOccs(r))
      .catch(fail);
    return () => {
      alive = false;
    };
  }, [from, to, eventsVersion, calendars, fail]);

  const items = useMemo(() => itemsFor(occs, showTasks ? tasks : []), [occs, tasks, showTasks]);

  const move = (dir: number) =>
    setAnchor((a) => (mode === "day" ? addDays(a, dir) : mode === "week" ? addDays(a, 7 * dir) : new Date(a.getFullYear(), a.getMonth() + dir, 1)));

  // Clavier : ← → pour changer de période, A pour aujourd'hui, M / S / J pour le mois, la semaine ou le jour, N pour un événement.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector(".modal-backdrop, .menu") || (e.key !== "Escape" && useApp.getState().pane === "side")) return;
      const k = e.key.toLowerCase();
      if (e.key === "Escape" && sideOpen) setSideOpen(false);
      else if (e.key === "ArrowLeft") move(-1);
      else if (e.key === "ArrowRight") move(1);
      else if (k === "a") setAnchor(startOfDay(new Date()));
      else if (k === "m") setMode("month");
      else if (k === "s") setMode("week");
      else if (k === "j") setMode("day");
      else if (k === "n") {
        const d = new Date();
        d.setMinutes(0, 0, 0);
        d.setHours(d.getHours() + 1);
        newAt(sameDay(anchor, new Date()) || mode === "month" ? d : new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), 9), false);
      }
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const openItem = (it: Item) => {
    if (it.task) setTaskOpen(it.task.id);
    else if (it.occ!.row) useApp.getState().openPage(it.occ!.pageId!);
    else setDialog({ mode: "edit", eventId: it.occ!.eventId, occurrence: it.occ!.start });
  };

  const newAt = (start: Date, allDay: boolean) => {
    setDialog(
      allDay
        ? { mode: "new", start: toDateStr(start), end: toDateStr(addDays(start, 1)), allDay: true }
        : { mode: "new", start: toDateTimeStr(start), end: toDateTimeStr(new Date(start.getTime() + 3600_000)), allDay: false },
    );
  };

  const onDrop = async (e: DragEvent, day: Date, minutes: number | null) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData(DRAG);
    if (!raw) return;
    const data = JSON.parse(raw) as { task?: string; event?: string; start?: string };
    try {
      if (data.task) {
        const t = tasks.find((x) => x.id === data.task);
        if (!t) return;
        let due: string;
        if (minutes !== null) {
          const d = new Date(day);
          d.setMinutes(minutes);
          due = toDateTimeStr(d);
        } else {
          due = t.due && hasTime(t.due) ? `${toDateStr(day)}${t.due.slice(10)}` : toDateStr(day);
        }
        await updateTask(t.id, { due });
        return;
      }
      const o = occs.find((x) => x.eventId === data.event && x.start === data.start);
      if (!o || (minutes !== null && o.allDay)) return; // une journée entière ne se pose pas sur une heure
      if (o.row) return await moveRowDate(o, toDateStr(day));
      const s = parseLocal(o.start);
      const ns = new Date(day);
      if (minutes !== null) ns.setMinutes(minutes);
      else ns.setHours(s.getHours(), s.getMinutes());
      await reschedule(o, ns, new Date(ns.getTime() + parseLocal(o.end).getTime() - s.getTime()));
    } catch (err) {
      fail(err);
    }
  };

  const openTask = tasks.find((t) => t.id === taskOpen);

  return (
    <div className="agenda-page calendar-page">
      <header className="page-topbar">
        <nav className="crumbs">
          <span className="crumb current">{tl("Calendrier")}</span>
        </nav>
      </header>
      <div className="cal-layout">
        <div className="cal-main" onPointerDown={(e) => sideOpen && !(e.target as HTMLElement).closest(".cal-side-toggle") && setSideOpen(false)}>
          <div className="cal-toolbar">
            <div className="row">
              <button className="btn small" title={tl("Aujourd'hui (A)")} onClick={() => setAnchor(startOfDay(new Date()))}>
                {tl("Aujourd'hui")}
              </button>
              <button className="icon-btn" title={tl("Précédent (←)")} onClick={() => move(-1)}>
                <Icon name="chevronRight" size={16} className="flip" />
              </button>
              <button className="icon-btn" title={tl("Suivant (→)")} onClick={() => move(1)}>
                <Icon name="chevronRight" size={16} />
              </button>
              <h2 className="cal-title">{mode === "day" ? `${dayLabel(anchor)} ${anchor.getFullYear()}` : mode === "week" ? weekLabel(startOfWeek(anchor)) : monthLabel(anchor.getFullYear(), anchor.getMonth())}</h2>
            </div>
            <div className="row">
              <button className={`btn small cal-side-toggle${sideOpen ? " on" : ""}`} aria-expanded={sideOpen} aria-controls="cal-side" onClick={() => setSideOpen(!sideOpen)}>
                {tl("Calendriers")}
              </button>
              <div className="segmented">
                <button className={mode === "month" ? "on" : ""} title={tl("Mois (M)")} onClick={() => setMode("month")}>
                  {tl("Mois")}
                </button>
                <button className={mode === "week" ? "on" : ""} title={tl("Semaine (S)")} onClick={() => setMode("week")}>
                  {tl("Semaine")}
                </button>
                <button className={mode === "day" ? "on" : ""} title={tl("Jour (J)")} onClick={() => setMode("day")}>
                  {tl("Jour")}
                </button>
              </div>
              <button
                className="btn primary small"
                onClick={() => {
                  const d = new Date();
                  d.setMinutes(0, 0, 0);
                  d.setHours(d.getHours() + 1);
                  newAt(sameDay(anchor, new Date()) || mode === "month" ? d : new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), 9), false);
                }}
              >
                <Icon name="plus" size={14} /> {tl("Événement")}
              </button>
            </div>
          </div>
          {mode === "month" ? (
            <MonthView
              anchor={anchor}
              items={items}
              onOpen={openItem}
              onNew={(d) => newAt(d, true)}
              onDrop={onDrop}
              onShowWeek={(d) => {
                setAnchor(d);
                setMode("week");
              }}
            />
          ) : (
            <WeekView
              key={mode}
              anchor={anchor}
              single={mode === "day"}
              items={items}
              onOpen={openItem}
              onNewAt={newAt}
              onDrop={onDrop}
              onResize={(it, end) => void reschedule(it.occ!, parseLocal(it.occ!.start), end).catch(fail)}
              onShowDay={
                mode === "week"
                  ? (d) => {
                      setAnchor(d);
                      setMode("day");
                    }
                  : undefined
              }
            />
          )}
        </div>
        <CalendarsPanel open={sideOpen} showTasks={showTasks} setShowTasks={setShowTasks} />
      </div>
      {dialog && <EventDialog key={dialog.mode === "edit" ? dialog.eventId + dialog.occurrence : "new"} target={dialog} onClose={() => setDialog(null)} />}
      {openTask && <TaskDetail task={openTask} onClose={() => setTaskOpen(null)} />}
    </div>
  );
}
