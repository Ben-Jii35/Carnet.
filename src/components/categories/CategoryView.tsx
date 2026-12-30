import { PageIcon } from "../common/PageIcon";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../api";
import type { AgendaEvent, Occurrence, PageKind, Task } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { useCategories } from "../../stores/categories";
import { displayTitle } from "../../stores/tree";
import { addDays, dayLabel, dueLabel, hasTime, parseLocal, shortDate, taskGroup, timeLabel, toDateStr, toDateTimeStr } from "../agenda/dates";
import { EventDialog, type EventTarget } from "../agenda/EventDialog";
import { PRIORITY_LABELS, QuickAdd, TaskCheck, TaskDetail } from "../agenda/TasksView";
import { Icon, kindIcon, type IconName } from "../common/Icon";
import { Popover, usePopover } from "../common/Popover";
import { relativeTime } from "../home/format";
import { sortTodo, splitEvents, type DatedEvent } from "./categoryData";
import { CategoryForm } from "./forms";
import { categoryIcon } from "./look";
import { plural, t as tl } from "../../i18n";

const KIND_LABELS: Record<PageKind, string> = {
  document: tl("Page"),
  database: tl("Base de données"),
  drawing: tl("Dessin"),
  mindmap: tl("Carte mentale"),
  code: tl("Dossier de code"),
  folder: tl("Dossier"),
};

/** Bloc de la page : titre, compteur, action à droite. */
function Section({ icon, title, count, action, card, children }: { icon: IconName; title: string; count: number; action?: ReactNode; card?: boolean; children: ReactNode }) {
  return (
    <section className={`cat-section${card ? " card-look" : ""}`}>
      <div className="cat-section-head">
        <h2>
          <Icon name={icon} size={15} /> {title} <span className="count">{count}</span>
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Éléments terminés ou passés, repliés par défaut. */
function Folded({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="link-btn cat-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? "chevronDown" : "chevronRight"} size={12} /> {label}
      </button>
      {open && children}
    </>
  );
}

function TaskLine({ task, selected, onOpen }: { task: Task; selected: boolean; onOpen: () => void }) {
  const late = !task.done && taskGroup(task.due) === "overdue";
  return (
    <div className={`task-row${selected ? " selected" : ""}${task.done ? " is-done" : ""}`}>
      <TaskCheck task={task} />
      <button className="cat-line" onClick={onOpen}>
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {task.priority > 0 && (
            <span className={`prio p${task.priority}`} title={tl("Priorité {0}", PRIORITY_LABELS[task.priority].toLowerCase())}>
              {"!".repeat(task.priority)}
            </span>
          )}
          {task.due && <span className={`task-due${late ? " late" : ""}`}>{dueLabel(task.due)}</span>}
        </span>
      </button>
    </div>
  );
}

function EventLine({ item, onOpen }: { item: DatedEvent; onOpen: () => void }) {
  const { event, start } = item;
  const d = parseLocal(start);
  const [day, month] = shortDate(d).split(" ");
  return (
    <button className="cat-event" onClick={onOpen}>
      <span className="cat-date" aria-hidden="true">
        <strong>{day}</strong>
        <span>{month}</span>
      </span>
      <span className="cat-event-text">
        <span className="ellipsis">{event.title}</span>
        <span className="muted small ellipsis">
          {dayLabel(d)}
          {hasTime(start) && ` · ${timeLabel(d)}`}
          {event.location && ` · ${event.location}`}
        </span>
      </span>
      {event.rrule && <Icon name="repeat" size={13} className="muted" />}
    </button>
  );
}

/** Tout ce qui porte une catégorie : pages, tâches, événements. */
export function CategoryView({ id }: { id: string }) {
  const { categories, byType, load, setItem } = useCategories();
  const { pages, openPage, createPage, setView, fail } = useApp();
  const { tasks, calendars, eventsVersion, loadTasks, loadCalendars } = useAgenda();
  const [events, setEvents] = useState<AgendaEvent[]>([]);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [dialog, setDialog] = useState<EventTarget | null>(null);
  const look = usePopover();
  const cat = categories.find((c) => c.id === id);

  useEffect(() => {
    setSelected(null);
    loadTasks();
    loadCalendars();
  }, [id, loadTasks, loadCalendars]);
  useEffect(() => {
    load();
  }, [id, eventsVersion, load]);

  const eventIds = Object.entries(byType.event).filter(([, ids]) => ids.includes(id)).map(([e]) => e);
  const key = eventIds.join(",");
  useEffect(() => {
    let live = true;
    const today = new Date();
    Promise.all([
      Promise.all(eventIds.map((e) => api.eventGet(e).catch(() => null))),
      // Prochaine date des séries : on regarde un an devant.
      eventIds.length ? api.agendaRange(toDateStr(today), toDateStr(addDays(today, 366))) : [],
    ])
      .then(([list, occ]) => {
        if (!live) return;
        setEvents(list.filter((e) => e !== null));
        setOccurrences(occ);
      })
      .catch(fail);
    return () => {
      live = false;
    };
  }, [key, eventsVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cat) return <div className="empty-state"><p>{tl("Catégorie introuvable.")}</p></div>;
  const has = (t: "page" | "task", itemId: string) => (byType[t][itemId] ?? []).includes(id);
  const catPages = pages.filter((p) => p.trashedAt === null && has("page", p.id)).sort((a, b) => b.updatedAt - a.updatedAt);
  const catTasks = tasks.filter((t) => has("task", t.id));
  const todo = sortTodo(catTasks.filter((t) => !t.done));
  const done = catTasks.filter((t) => t.done).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const { upcoming, past } = splitEvents(events, occurrences, new Set(calendars.filter((c) => c.visible).map((c) => c.id)));
  const sel = catTasks.find((t) => t.id === selected);

  const newPage = async () => {
    const p = await createPage(null);
    if (p) await setItem("page", p.id, [id]);
  };
  const newEvent = () => {
    const start = new Date();
    start.setHours(start.getHours() + 1, 0, 0, 0);
    const end = new Date(start.getTime() + 3_600_000);
    setDialog({ mode: "new", start: toDateTimeStr(start), end: toDateTimeStr(end), allDay: false });
  };
  const taskLine = (t: Task) => <TaskLine key={t.id} task={t} selected={t.id === selected} onOpen={() => setSelected(t.id)} />;
  const eventLine = (x: DatedEvent) => <EventLine key={x.event.id} item={x} onOpen={() => setDialog({ mode: "edit", eventId: x.event.id, occurrence: x.start })} />;

  return (
    <div className={`agenda-page cat-page${sel ? " with-panel" : ""}`} style={{ ["--cat" as string]: cat.color }}>
      <header className="page-topbar">
        <nav className="crumbs">
          <span className="crumb current">{tl("Catégorie")}</span>
        </nav>
      </header>
      <div className="agenda-body">
        <div className="cat-head">
          <button className="cat-badge" title={tl("Couleur et icône")} aria-label={tl("Couleur et icône")} onClick={look.open}>
            <Icon name={categoryIcon(cat)} size={24} />
          </button>
          <div className="cat-head-text">
            <h1>{cat.name}</h1>
            <p className="muted small">
              {[
                plural(catPages.length, "{0} page", "{0} pages"),
                plural(todo.length, "{0} tâche à faire", "{0} tâches à faire"),
                plural(upcoming.length, "{0} événement à venir", "{0} événements à venir"),
              ].join(" · ")}
            </p>
          </div>
          <button className="icon-btn" title={tl("Gérer les catégories")} aria-label={tl("Gérer les catégories")} onClick={() => setView({ kind: "settings", tab: "organisation" })}>
            <Icon name="settings" size={16} />
          </button>
        </div>

        <Section icon="page" title={tl("Pages")} count={catPages.length}>
          <div className="cat-pages">
            {catPages.map((p) => (
              <button key={p.id} className="cat-page-card" onClick={() => openPage(p.id)}>
                <span className="cat-page-icon"><PageIcon icon={p.icon} fallback={kindIcon(p.kind)} size={17} /></span>
                <span className="cat-page-text">
                  <span className="cat-page-title">
                    <span className="ellipsis">{displayTitle(p)}</span>
                    {p.isLocked && <Icon name="lock" size={12} className="muted" />}
                  </span>
                  <span className="muted small ellipsis">
                    {KIND_LABELS[p.kind]} · {relativeTime(p.updatedAt)}
                  </span>
                </span>
              </button>
            ))}
            <button className="cat-page-card new" onClick={newPage}>
              <span className="cat-page-icon">
                <Icon name="plus" size={16} />
              </span>
              {tl("Nouvelle page")}
            </button>
          </div>
        </Section>

        <div className="cat-columns">
          <Section card icon="tasks" title={tl("Tâches")} count={todo.length}>
            <QuickAdd categoryId={id} />
            {todo.length === 0 && <p className="muted small cat-empty">{done.length ? tl("Tout est fait.") : tl("Aucune tâche.")}</p>}
            {todo.map(taskLine)}
            {done.length > 0 && <Folded key={id} label={`${tl("Terminées")} (${done.length})`}>{done.map(taskLine)}</Folded>}
          </Section>
          <Section
            card
            icon="calendar"
            title={tl("Événements")}
            count={upcoming.length}
            action={
              <button className="icon-btn" title={tl("Nouvel événement")} aria-label={tl("Nouvel événement")} onClick={newEvent}>
                <Icon name="plus" size={15} />
              </button>
            }
          >
            {upcoming.length === 0 && <p className="muted small cat-empty">{tl("Aucun événement à venir.")}</p>}
            {upcoming.map(eventLine)}
            {past.length > 0 && <Folded key={id} label={`${tl("Passés")} (${past.length})`}>{past.map(eventLine)}</Folded>}
          </Section>
        </div>
      </div>
      {look.anchor && (
        <Popover anchor={look.anchor} onClose={look.close} width={270} className="cat-pop">
          <CategoryForm category={cat} onDone={look.close} />
        </Popover>
      )}
      {sel && <TaskDetail task={sel} onClose={() => setSelected(null)} />}
      {dialog && <EventDialog target={dialog} categoryId={id} onClose={() => setDialog(null)} />}
    </div>
  );
}
