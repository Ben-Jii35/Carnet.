import { useEffect, useState } from "react";
import { api } from "../../api";
import type { AgendaEvent } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { useCategories } from "../../stores/categories";
import { displayTitle } from "../../stores/tree";
import { dueLabel, parseLocal, dayLabel, timeLabel, hasTime } from "../agenda/dates";
import { TaskCheck } from "../agenda/TasksView";
import { Icon, kindIcon } from "../common/Icon";
import { t as tl } from "../../i18n";

/** Tout ce qui porte une catégorie : pages, tâches, événements. */
export function CategoryView({ id }: { id: string }) {
  const { categories, byType, load } = useCategories();
  const { pages, openPage, setView, fail } = useApp();
  const { tasks, loadTasks } = useAgenda();
  const [events, setEvents] = useState<AgendaEvent[]>([]);
  const cat = categories.find((c) => c.id === id);

  useEffect(() => {
    load();
    loadTasks();
  }, [id, load, loadTasks]);

  const eventIds = Object.entries(byType.event).filter(([, ids]) => ids.includes(id)).map(([e]) => e);
  const key = eventIds.join(",");
  useEffect(() => {
    Promise.all(eventIds.map((e) => api.eventGet(e).catch(() => null)))
      .then((r) => setEvents((r.filter(Boolean) as AgendaEvent[]).sort((a, b) => a.start.localeCompare(b.start))))
      .catch(fail);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cat) return <div className="empty-state"><p>{tl("Catégorie introuvable.")}</p></div>;
  const has = (t: "page" | "task", itemId: string) => (byType[t][itemId] ?? []).includes(id);
  const catPages = pages.filter((p) => p.trashedAt === null && has("page", p.id));
  const catTasks = tasks.filter((t) => has("task", t.id));

  return (
    <div className="agenda-page">
      <header className="page-topbar">
        <nav className="crumbs">
          <span className="crumb current">{tl("Catégorie")}</span>
        </nav>
      </header>
      <div className="agenda-body">
        <div className="agenda-head">
          <h1 className="cat-title" style={{ ["--cat" as string]: cat.color }}>
            <span className="cat-dot big" /> {cat.name}
          </h1>
          <button className="btn small ghost" onClick={() => setView({ kind: "settings", tab: "organisation" })}>
            {tl("Gérer les catégories")}
          </button>
        </div>
        <section className="task-group">
          <h4 className="side-heading">{tl("Pages")} <span className="count">{catPages.length}</span></h4>
          {catPages.length === 0 && <p className="muted small pad">{tl("Aucune page.")}</p>}
          {catPages.map((p) => (
            <button key={p.id} className="task-row cat-item" onClick={() => openPage(p.id)}>
              <span className="tree-icon">{p.icon ?? <Icon name={kindIcon(p.kind)} size={15} />}</span>
              <span className="task-title">{displayTitle(p)}</span>
              {p.isLocked && <Icon name="lock" size={12} className="muted" />}
            </button>
          ))}
        </section>
        <section className="task-group">
          <h4 className="side-heading">{tl("Tâches")} <span className="count">{catTasks.length}</span></h4>
          {catTasks.length === 0 && <p className="muted small pad">{tl("Aucune tâche.")}</p>}
          {catTasks.map((t) => (
            <div key={t.id} className={`task-row${t.done ? " is-done" : ""}`} onClick={() => setView({ kind: "tasks" })}>
              <TaskCheck task={t} />
              <span className="task-title">{t.title}</span>
              {t.due && <span className="task-meta">{dueLabel(t.due)}</span>}
            </div>
          ))}
        </section>
        <section className="task-group">
          <h4 className="side-heading">{tl("Événements")} <span className="count">{events.length}</span></h4>
          {events.length === 0 && <p className="muted small pad">{tl("Aucun événement.")}</p>}
          {events.map((e) => {
            const s = parseLocal(e.start);
            return (
              <div key={e.id} className="task-row" onClick={() => setView({ kind: "calendar" })}>
                <Icon name={e.rrule ? "repeat" : "calendar"} size={14} className="muted" />
                <span className="task-title">{e.title}</span>
                <span className="task-meta">
                  {dayLabel(s)}
                  {hasTime(e.start) ? ` · ${timeLabel(s)}` : ""}
                </span>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
