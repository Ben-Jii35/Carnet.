import { PageIcon } from "../common/PageIcon";
import { withShortcut } from "../../stores/shortcutKeys";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { Occurrence, PageKind, Task } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { agendaRange } from "../../stores/dbDates";
import { useApp } from "../../stores/app";
import { HOME_BLOCKS, lastPageKey, usePrefs, type HomeBlockId, type SidebarModuleId } from "../../stores/prefs";
import { displayTitle } from "../../stores/tree";
import { addDays, dayLabel, dueLabel, monthGrid, monthLabel, parseLocal, sameDay, startOfDay, timeLabel, toDateStr, toDateTimeStr, WEEKDAYS_SHORT } from "../agenda/dates";
import { EventDialog, type EventTarget } from "../agenda/EventDialog";
import { Icon, kindIcon, type IconName } from "../common/Icon";
import { createDatabase } from "../sidebar/newItems";
import { agendaDays, greeting, findJournal, journalStreak, journalTitle, journalTitles, lookbackDays, previewLines, relativeTime } from "./format";
import { capture } from "../../stores/capture";
import { openJournal } from "../../stores/journal";
import { CaptureForm } from "../capture/CaptureForm";
import { openTemplatePicker } from "../common/TemplatePicker";
import { markdownToDoc } from "../editor/markdown";
import { openWeeklyReview } from "../../stores/review";
import { ContextMenu } from "../common/ContextMenu";
import { taskMenuItems } from "../agenda/TasksView";
import { t as tl } from "../../i18n";

const QUICK: { kind: PageKind | "database"; label: string; icon: IconName }[] = [
  { kind: "document", label: tl("Page"), icon: "page" },
  { kind: "database", label: tl("Base de données"), icon: "table" },
  { kind: "drawing", label: tl("Dessin"), icon: "pen" },
  { kind: "mindmap", label: tl("Carte mentale"), icon: "mindmap" },
  { kind: "code", label: tl("Dossier de code"), icon: "folderCode" },
  { kind: "folder", label: tl("Dossier"), icon: "folder" },
];

const PRIORITY = ["", "basse", "moyenne", "haute"];

export function HomeView() {
  const { vault, pages, openPage, createPage, setView, setSearchOpen } = useApp();
  const { tasks, calendars, loadTasks, loadCalendars, updateTask, deleteTask, eventsVersion } = useAgenda();
  const homeHidden = usePrefs((s) => s.homeHidden);
  const sidebarHidden = usePrefs((s) => s.sidebar.hidden);
  const sidebarPinned = useApp((s) => s.sidebarPinned);
  const [events, setEvents] = useState<Occurrence[]>([]);
  const [monthEvents, setMonthEvents] = useState<Occurrence[]>([]);
  const [from, setFrom] = useState(() => startOfDay(new Date()));
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [dialog, setDialog] = useState<EventTarget | null>(null);
  const [undatedOpen, setUndatedOpen] = useState(false);
  const show = (id: HomeBlockId) => !homeHidden.includes(id);
  // Pas de bouton en double : l'accueil ne reprend que ce que la barre latérale ne montre pas.
  const inSidebar = (id: SidebarModuleId) => sidebarPinned && !sidebarHidden.includes(id);

  useEffect(() => {
    loadTasks();
    loadCalendars();
  }, [loadTasks, loadCalendars]);
  useEffect(() => {
    let alive = true;
    agendaRange(toDateStr(from), toDateStr(addDays(from, 7)))
      .then((r) => alive && setEvents(r))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [from, eventsVersion]);
  const grid = useMemo(() => monthGrid(month.getFullYear(), month.getMonth()), [month]);
  useEffect(() => {
    let alive = true;
    agendaRange(toDateStr(grid[0]), toDateStr(addDays(grid[41], 1)))
      .then((r) => alive && setMonthEvents(r))
      .catch(() => alive && setMonthEvents([]));
    return () => {
      alive = false;
    };
  }, [grid, eventsVersion]);

  const now = new Date();
  const isToday = sameDay(from, now);
  const live = pages.filter((p) => p.trashedAt === null && !p.isTemplate);
  const recent = [...live].filter((p) => p.kind !== "folder").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
  const favorites = live.filter((p) => p.isFavorite);
  const agenda = useMemo(() => agendaDays(tasks, events, new Date(), 7, from), [tasks, events, from]);
  const today = useMemo(() => agendaDays(tasks, events, new Date(), 1), [tasks, events]);
  const undated = tasks.filter((t) => !t.done && !t.due);
  const dueToday = today.overdue.length + (today.days[0]?.tasks.length ?? 0);
  const eventsToday = isToday ? (agenda.days[0]?.events.filter((o) => !o.row).length ?? 0) : 0;
  const lastId = vault ? localStorage.getItem(lastPageKey(vault.id)) : null;
  const last = live.find((p) => p.id === lastId);
  const busyDays = useMemo(() => {
    const set = new Set<string>();
    for (const o of monthEvents) set.add(o.start.slice(0, 10));
    for (const t of tasks) if (!t.done && t.due) set.add(t.due.slice(0, 10));
    return set;
  }, [monthEvents, tasks]);

  const quick = (k: (typeof QUICK)[number]["kind"]) => (k === "database" ? createDatabase(null) : createPage(null, k));
  const newEvent = (day: Date) => {
    const start = new Date(day);
    start.setHours(sameDay(day, now) ? Math.min(now.getHours() + 1, 23) : 9, 0, 0, 0);
    setDialog({ mode: "new", start: toDateTimeStr(start), end: toDateTimeStr(new Date(start.getTime() + 3600_000)), allDay: false });
  };
  const tomorrow = toDateStr(addDays(startOfDay(now), 1));

  return (
    <div className="home">
      <header className="home-head">
        <div>
          <p className="home-date">{dayLabel(now)}</p>
          <h1>
            {greeting(now)}
            <span className="brand-dot">.</span>
          </h1>
          <div className="home-chips">
            <button className="chip" onClick={() => setView({ kind: "tasks" })}>
              <Icon name="tasks" size={13} /> {dueToday} {tl("tâche")}{dueToday > 1 ? "s" : ""} {tl("aujourd'hui")}
            </button>
            {today.overdue.length > 0 && (
              <button className="chip late" onClick={() => setView({ kind: "tasks" })}>
                {today.overdue.length} {tl("en retard")}
              </button>
            )}
            <button className="chip" onClick={() => setView({ kind: "calendar" })}>
              <Icon name="calendar" size={13} /> {eventsToday} {tl("événement")}{eventsToday > 1 ? "s" : ""}
            </button>
            <span className="chip ghost">
              <Icon name="page" size={13} /> {live.length} {tl(live.length > 1 ? "pages" : "page")}
            </span>
          </div>
        </div>
        <div className="row">
          {!inSidebar("search") && (
            <button className="btn small ghost" onClick={() => setSearchOpen(true)} title={withShortcut(tl("Rechercher"), "search")}>
              <Icon name="search" size={14} /> {tl("Rechercher")}
            </button>
          )}
          <button className="btn small ghost" title={tl("Personnaliser l'accueil")} onClick={() => setView({ kind: "settings", tab: "home" })}>
            <Icon name="settings" size={14} />
          </button>
        </div>
      </header>

      {show("capture") && <Capture />}

      {(show("quick") || (show("resume") && last)) && (
        <div className="home-strip">
          {show("resume") && last && (
            <button className="home-resume" onClick={() => openPage(last.id)} title={tl("Reprendre où j'en étais")}>
              <Icon name="clock" size={14} className="muted" />
              <span className="tree-icon"><PageIcon icon={last.icon} fallback={kindIcon(last.kind)} size={15} /></span>
              <span className="ellipsis">{displayTitle(last)}</span>
              <Icon name="chevronRight" size={14} className="muted" />
            </button>
          )}
          {show("quick") && (
            <div className="home-quick" aria-label={tl("Création rapide")}>
              <span className="muted small">{tl("Nouveau")}</span>
              {QUICK.map((q) => (
                <button key={q.kind} className="quick-chip" onClick={() => quick(q.kind)} title={tl("Créer : {0}", q.label.toLowerCase())}>
                  <Icon name={q.icon} size={14} /> {q.label}
                </button>
              ))}
              <button className="quick-chip" onClick={() => openTemplatePicker()} title={tl("Créer depuis un modèle")}>
                <Icon name="template" size={14} /> {tl("Modèle")}
              </button>
              {!show("journal") && !inSidebar("journal") && (
                <button className="quick-chip accent" onClick={() => void openJournal()} title={journalTitle(now)}>
                  <Icon name="pen" size={14} /> {tl("Note du jour")}
                </button>
              )}
              {[0, 5, 6].includes(now.getDay()) && (
                <button className="quick-chip" onClick={() => void openWeeklyReview()} title={tl("Bilan des 7 derniers jours")}>
                  <Icon name="calendar" size={14} /> {tl("Revue de la semaine")}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="home-columns">
        <div className="home-col">
          {show("today") && (
            <section className="home-card">
              <div className="home-card-head">
                <h3>
                  <Icon name="calendar" size={15} /> {isToday ? tl("Cette semaine") : tl("À partir du {0}", dayLabel(from))}
                </h3>
                <span className="row">
                  {!isToday && (
                    <button className="link-btn" onClick={() => setFrom(startOfDay(new Date()))}>
                      {tl("Aujourd'hui")}
                    </button>
                  )}
                  <button className="link-btn" onClick={() => newEvent(from)}>
                    {tl("+ Événement")}
                  </button>
                </span>
              </div>
              {agenda.overdue.length > 0 && (
                <div className="agenda-day">
                  <div className="agenda-label late">{tl("En retard")}</div>
                  {agenda.overdue.map((t) => (
                    <TaskLine
                      key={t.id}
                      t={t}
                      onToggle={(done) => updateTask(t.id, { done })}
                      onTomorrow={() => updateTask(t.id, { due: tomorrow })}
                      onDelete={() => deleteTask(t.id)}
                    />
                  ))}
                </div>
              )}
              {agenda.days.map((d, i) => (
                <div key={d.date.getTime()} className="agenda-day">
                  <div className="agenda-label">{d.label}</div>
                  {i === 0 && d.events.length === 0 && d.tasks.length === 0 && <p className="muted small pad-x">{tl("Rien de prévu.")}</p>}
                  {d.events.map((o) => (
                    <button
                      key={o.eventId + o.start}
                      className="home-event"
                      style={{ ["--cal" as string]: o.color }}
                      onClick={() => (o.row ? openPage(o.pageId!) : setDialog({ mode: "edit", eventId: o.eventId, occurrence: o.start }))}
                    >
                      <span className="home-event-time">{o.allDay ? tl("Journée") : timeLabel(parseLocal(o.start))}</span>
                      <span className="home-event-title ellipsis">{o.title || tl("Sans titre")}</span>
                      {o.location && <span className="muted small ellipsis">{o.location}</span>}
                    </button>
                  ))}
                  {d.tasks.map((t) => (
                    <TaskLine
                      key={t.id}
                      t={t}
                      onToggle={(done) => updateTask(t.id, { done })}
                      onTomorrow={sameDay(d.date, now) ? () => updateTask(t.id, { due: tomorrow }) : undefined}
                      onDelete={() => deleteTask(t.id)}
                    />
                  ))}
                </div>
              ))}
              {undated.length > 0 && (
                <div className="agenda-day">
                  <button className="agenda-label agenda-toggle" onClick={() => setUndatedOpen((x) => !x)} aria-expanded={undatedOpen}>
                    {tl("Sans date ·")} {undated.length} <Icon name={undatedOpen ? "chevronDown" : "chevronRight"} size={11} />
                  </button>
                  {undatedOpen &&
                    undated.map((t) => (
                      <TaskLine
                        key={t.id}
                        t={t}
                        onToggle={(done) => updateTask(t.id, { done })}
                        onTomorrow={() => updateTask(t.id, { due: toDateStr(startOfDay(now)) })}
                        tomorrowLabel={tl("Aujourd'hui")}
                        onDelete={() => deleteTask(t.id)}
                      />
                    ))}
                </div>
              )}
            </section>
          )}
          {show("recent") && (
            <section className="home-card">
              <div className="home-card-head">
                <h3>
                  <Icon name="clock" size={15} /> {tl("Récentes")}
                </h3>
              </div>
              {recent.length === 0 && <p className="muted small">{tl("Aucune page pour l'instant.")}</p>}
              {recent.map((p) => (
                <button key={p.id} className="home-page" onClick={() => openPage(p.id)}>
                  <span className="tree-icon"><PageIcon icon={p.icon} fallback={kindIcon(p.kind)} size={15} /></span>
                  <span className="grow ellipsis">{displayTitle(p)}</span>
                  {p.isLocked && <Icon name="lock" size={12} className="muted" />}
                  <span className="muted small">{relativeTime(p.updatedAt)}</span>
                </button>
              ))}
            </section>
          )}

          {show("scratch") && vault && <Scratchpad vaultId={vault.id} />}
        </div>

        <div className="home-col">
          {show("today") && (
            <section className="home-card mini-cal">
              <div className="home-card-head">
                <h3 className="mini-cal-title">{monthLabel(month.getFullYear(), month.getMonth())}</h3>
                <span className="row">
                  <button className="icon-btn tiny" title={tl("Mois précédent")} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
                    <Icon name="chevronRight" size={13} className="flip" />
                  </button>
                  <button className="icon-btn tiny" title={tl("Mois suivant")} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
                    <Icon name="chevronRight" size={13} />
                  </button>
                </span>
              </div>
              <div className="mini-grid">
                {WEEKDAYS_SHORT.map((w) => (
                  <span key={w} className="mini-wd">
                    {w.slice(0, 1).toUpperCase()}
                  </span>
                ))}
                {grid.map((d) => {
                  const key = toDateStr(d);
                  const cls = [
                    "mini-day",
                    d.getMonth() !== month.getMonth() && "other",
                    sameDay(d, now) && "today",
                    sameDay(d, from) && "sel",
                    busyDays.has(key) && "busy",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <button key={key} className={cls} onClick={() => setFrom(startOfDay(d))} onDoubleClick={() => newEvent(d)} title={tl("Double-clic : nouvel événement")}>
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {show("journal") && <JournalPreview />}

          {show("favorites") && (
            <section className="home-card">
              <div className="home-card-head">
                <h3>
                  <Icon name="star" size={15} /> {tl("Favoris")}
                </h3>
              </div>
              {favorites.length === 0 && <p className="muted small">{tl("Clic droit sur une page dans la barre latérale → Ajouter aux favoris.")}</p>}
              {favorites.map((p) => (
                <button key={p.id} className="home-page" onClick={() => openPage(p.id)}>
                  <span className="tree-icon"><PageIcon icon={p.icon} fallback={kindIcon(p.kind)} size={15} /></span>
                  <span className="grow ellipsis">{displayTitle(p)}</span>
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
      {HOME_BLOCKS.every((b) => homeHidden.includes(b.id)) && (
        <p className="muted small center">{tl("Tous les blocs sont masqués. Réactive-les dans Paramètres → Accueil.")}</p>
      )}
      {dialog && calendars.length > 0 && <EventDialog target={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}

function TaskLine({
  t,
  onToggle,
  onTomorrow,
  onDelete,
  tomorrowLabel = tl("Demain"),
}: {
  t: Task;
  onToggle: (done: boolean) => void;
  onTomorrow?: () => void;
  onDelete: () => void;
  tomorrowLabel?: string;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <div
      className="home-task"
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      {menu && <ContextMenu {...menu} items={taskMenuItems(t)} onClose={() => setMenu(null)} />}
      <input type="checkbox" checked={t.done} aria-label={tl("Terminer « {0} »", t.title)} onChange={(e) => onToggle(e.target.checked)} />
      <span className="grow ellipsis">{t.title}</span>
      {t.priority > 0 && (
        <span className={`prio prio-${t.priority}`} title={tl("Priorité {0}", PRIORITY[t.priority])}>
          {"!".repeat(t.priority)}
        </span>
      )}
      {t.due && <span className="muted small task-due">{dueLabel(t.due)}</span>}
      <span className="task-actions">
        {onTomorrow && (
          <button className="link-btn" onClick={onTomorrow} title={tl("Reporter : {0}", tomorrowLabel.toLowerCase())}>
            → {tomorrowLabel}
          </button>
        )}
        <button className="icon-btn tiny" onClick={onDelete} title={tl("Supprimer la tâche")}>
          <Icon name="trash" size={13} />
        </button>
      </span>
    </div>
  );
}

/** Capture rapide, en haut de l'accueil. */
function Capture() {
  const { toast, fail } = useApp();
  return (
    <CaptureForm
      onSubmit={async (mode, text) => {
        try {
          const message = await capture(mode, text);
          if (message) toast(message);
          return message !== null;
        } catch (e) {
          fail(e);
          return false;
        }
      }}
    />
  );
}

/** Bloc-notes : brouillon gardé sur cet ordinateur, transformable en page. */
function JournalPreview() {
  const page = useApp((s) => {
    const p = findJournal(s.pages);
    return p && !p.isLocked ? p : undefined;
  });
  const pages = useApp((s) => s.pages);
  const streak = useMemo(() => {
    const titles = new Set(pages.filter((p) => p.trashedAt === null && p.kind === "document").map((p) => p.title));
    return journalStreak((t) => titles.has(t));
  }, [pages]);
  const [lines, setLines] = useState<ReturnType<typeof previewLines>>([]);
  useEffect(() => {
    if (!page) return setLines([]);
    let alive = true;
    api
      .pageGetContent(page.id)
      .then((c) => alive && setLines(previewLines(c.data)))
      .catch(() => alive && setLines([]));
    return () => {
      alive = false;
    };
  }, [page?.id, page?.updatedAt]);

  return (
    <section className="home-card journal-preview">
      <div className="home-card-head">
        <h3>
          <Icon name="pen" size={15} /> {tl("Note du jour")}
          {streak >= 2 && (
            <span className="journal-streak" title={tl("Jours d'affilée avec une note du jour")}>
              {streak} {tl("jours d'affilée")}
            </span>
          )}
        </h3>
        <button className="link-btn" onClick={() => void openJournal()}>
          {page ? tl("Ouvrir") : tl("Commencer")}
        </button>
      </div>
      {lines.length === 0 ? (
        <p className="muted small">{page ? tl("Rien d'écrit pour l'instant.") : tl("Pas encore de note aujourd'hui. Le mode « Note » de la capture y écrit directement.")}</p>
      ) : (
        <button className="journal-lines" onClick={() => void openJournal()} title={tl("Ouvrir la note du jour")}>
          {lines.map((l, i) => (
            <span key={i} className={`jl ${l.kind}`}>
              {l.kind === "todo" ? "☐ " : l.kind === "done" ? "☑ " : ""}
              {l.text}
            </span>
          ))}
        </button>
      )}
      <Lookback />
    </section>
  );
}

/** Liens vers les notes du jour d'il y a une semaine, un mois, un an (s'il y en a). */
function Lookback() {
  const pages = useApp((s) => s.pages);
  const openPage = useApp((s) => s.openPage);
  const today = new Date().toDateString();
  const found = useMemo(() => {
    const byTitle = new Map(pages.filter((p) => p.trashedAt === null && p.kind === "document").map((p) => [p.title, p]));
    return lookbackDays().flatMap((x) => {
      const p = journalTitles(x.date).map((k) => byTitle.get(k)).find(Boolean);
      return p ? [{ ...x, page: p }] : [];
    });
  }, [pages, today]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!found.length) return null;
  return (
    <div className="journal-lookback">
      {found.map((x) => (
        <button key={x.label} className="chip" onClick={() => openPage(x.page.id)} title={x.page.title}>
          <Icon name="clock" size={13} /> {x.label}
        </button>
      ))}
    </div>
  );
}

function Scratchpad({ vaultId }: { vaultId: string }) {
  const key = `carnet.scratch.${vaultId}`;
  const { upsertPage, openPage, fail } = useApp();
  const [text, setText] = useState(() => localStorage.getItem(key) ?? "");
  useEffect(() => {
    const id = setTimeout(() => localStorage.setItem(key, text), 300);
    return () => clearTimeout(id);
  }, [key, text]);
  const toPage = async () => {
    const [first, ...rest] = text.trim().split("\n");
    try {
      const page = await api.pageCreate(null, first.replace(/^#+\s*/, "").slice(0, 120));
      if (rest.join("\n").trim()) await api.pageSaveContent(page.id, markdownToDoc(rest.join("\n").trim()));
      upsertPage(page);
      setText("");
      localStorage.removeItem(key);
      openPage(page.id);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <section className="home-card scratch">
      <div className="home-card-head">
        <h3>
          <Icon name="file" size={15} /> {tl("Bloc-notes")}
        </h3>
        {text.trim() && (
          <span className="row">
            <button className="link-btn" onClick={() => setText("")}>
              {tl("Effacer")}
            </button>
            <button className="link-btn" onClick={toPage}>
              {tl("Créer une page")}
            </button>
          </span>
        )}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={tl("Une idée, un numéro, une liste… La première ligne devient le titre si tu en fais une page. Markdown accepté.")}
        aria-label={tl("Bloc-notes")}
      />
    </section>
  );
}
