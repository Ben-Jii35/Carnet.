import { useEffect, useState } from "react";
import { api } from "../../api";
import type { Occurrence, PageKind } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { HOME_BLOCKS, usePrefs, type HomeBlockId } from "../../stores/prefs";
import { displayTitle } from "../../stores/tree";
import { addDays, dayLabel, dueLabel, parseLocal, startOfDay, taskGroup, timeLabel, toDateStr } from "../agenda/dates";
import { Icon, kindIcon, type IconName } from "../common/Icon";
import { createDatabase } from "../sidebar/Sidebar";
import { greeting, relativeTime } from "./format";

const QUICK: { kind: PageKind | "database"; label: string; icon: IconName }[] = [
  { kind: "document", label: "Page", icon: "page" },
  { kind: "database", label: "Base de données", icon: "table" },
  { kind: "drawing", label: "Dessin", icon: "pen" },
  { kind: "mindmap", label: "Carte mentale", icon: "mindmap" },
  { kind: "folder", label: "Dossier", icon: "folder" },
];

export function HomeView() {
  const { vault, pages, openPage, createPage, setView } = useApp();
  const { tasks, loadTasks, updateTask, eventsVersion } = useAgenda();
  const homeHidden = usePrefs((s) => s.homeHidden);
  const [events, setEvents] = useState<Occurrence[]>([]);
  const show = (id: HomeBlockId) => !homeHidden.includes(id);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);
  useEffect(() => {
    const today = startOfDay(new Date());
    let alive = true;
    api
      .agendaRange(toDateStr(today), toDateStr(addDays(today, 1)))
      .then((r) => alive && setEvents(r.filter((o) => parseLocal(o.start) < addDays(today, 1) && parseLocal(o.end) >= today)))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [eventsVersion]);

  const now = new Date();
  const live = pages.filter((p) => p.trashedAt === null && !p.isTemplate);
  const recent = [...live].filter((p) => p.kind !== "folder").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  const favorites = live.filter((p) => p.isFavorite);
  const due = tasks
    .filter((t) => !t.done && ["overdue", "today"].includes(taskGroup(t.due)))
    .sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "") || b.priority - a.priority);
  const sortedEvents = [...events].sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));

  const quick = (k: (typeof QUICK)[number]["kind"]) => (k === "database" ? createDatabase(null) : createPage(null, k));

  return (
    <div className="home">
      <header className="home-head">
        <div>
          <p className="home-date">{dayLabel(now)}</p>
          <h1>
            {greeting(now)}
            <span className="brand-dot">.</span>
          </h1>
          <p className="muted">
            {vault?.name} · {live.length} page{live.length > 1 ? "s" : ""}
            {due.length > 0 && ` · ${due.length} tâche${due.length > 1 ? "s" : ""} pour aujourd'hui`}
          </p>
        </div>
        <button className="btn small ghost" title="Personnaliser l'accueil" onClick={() => setView({ kind: "settings", tab: "home" })}>
          <Icon name="settings" size={14} /> Personnaliser
        </button>
      </header>

      {show("quick") && (
        <section className="home-quick" aria-label="Création rapide">
          {QUICK.map((q) => (
            <button key={q.kind} className="quick-card" onClick={() => quick(q.kind)} title={`Créer : ${q.label.toLowerCase()}`}>
              <span className="quick-ico">
                <Icon name={q.icon} size={18} />
              </span>
              <span>{q.label}</span>
            </button>
          ))}
        </section>
      )}

      <div className="home-grid">
        {show("today") && (
          <section className="home-card">
            <div className="home-card-head">
              <h3>
                <Icon name="calendar" size={15} /> Aujourd'hui
              </h3>
              <button className="link-btn" onClick={() => setView({ kind: "calendar" })}>
                Calendrier
              </button>
            </div>
            {sortedEvents.length === 0 && due.length === 0 && <p className="muted small">Rien de prévu. Profites-en !</p>}
            {sortedEvents.map((o) => (
              <div key={o.eventId + o.start} className="home-event" style={{ ["--cal" as string]: o.color }}>
                <span className="home-event-time">{o.allDay ? "Journée" : timeLabel(parseLocal(o.start))}</span>
                <span className="home-event-title">{o.title || "Sans titre"}</span>
                {o.location && <span className="muted small">{o.location}</span>}
              </div>
            ))}
            {due.map((t) => (
              <label key={t.id} className="home-task">
                <input type="checkbox" checked={t.done} onChange={(e) => updateTask(t.id, { done: e.target.checked })} />
                <span className="grow">{t.title}</span>
                {t.due && (
                  <span className={`small ${taskGroup(t.due) === "overdue" ? "late" : "muted"}`}>{dueLabel(t.due)}</span>
                )}
              </label>
            ))}
            {(sortedEvents.length > 0 || due.length > 0) && (
              <button className="link-btn" onClick={() => setView({ kind: "tasks" })}>
                Toutes les tâches
              </button>
            )}
          </section>
        )}

        {show("recent") && (
          <section className="home-card">
            <div className="home-card-head">
              <h3>
                <Icon name="clock" size={15} /> Récemment modifiées
              </h3>
            </div>
            {recent.length === 0 && <p className="muted small">Aucune page pour l'instant.</p>}
            {recent.map((p) => (
              <button key={p.id} className="home-page" onClick={() => openPage(p.id)}>
                <span className="tree-icon">{p.icon ?? <Icon name={kindIcon(p.kind)} size={15} />}</span>
                <span className="grow ellipsis">{displayTitle(p)}</span>
                {p.isLocked && <Icon name="lock" size={12} className="muted" />}
                <span className="muted small">{relativeTime(p.updatedAt)}</span>
              </button>
            ))}
          </section>
        )}

        {show("favorites") && (
          <section className="home-card">
            <div className="home-card-head">
              <h3>
                <Icon name="star" size={15} /> Favoris
              </h3>
            </div>
            {favorites.length === 0 && (
              <p className="muted small">Ajoute une page aux favoris (clic droit dans la barre latérale) pour la retrouver ici.</p>
            )}
            <div className="home-favs">
              {favorites.map((p) => (
                <button key={p.id} className="fav-tile" onClick={() => openPage(p.id)}>
                  <span className="fav-ico">{p.icon ?? <Icon name={kindIcon(p.kind)} size={18} />}</span>
                  <span className="ellipsis">{displayTitle(p)}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      {HOME_BLOCKS.every((b) => homeHidden.includes(b.id)) && (
        <p className="muted small center">
          Tous les blocs sont masqués. Réactive-les dans Paramètres → Accueil.
        </p>
      )}
    </div>
  );
}
