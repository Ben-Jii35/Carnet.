import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import type { Occurrence, PageKind, Task } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { HOME_BLOCKS, lastPageKey, usePrefs, type HomeBlockId } from "../../stores/prefs";
import { displayTitle } from "../../stores/tree";
import { addDays, dayLabel, dueLabel, parseLocal, parseQuickTask, startOfDay, timeLabel, toDateStr } from "../agenda/dates";
import { Icon, kindIcon, type IconName } from "../common/Icon";
import { createDatabase } from "../sidebar/Sidebar";
import { agendaDays, greeting, journalTitle, relativeTime } from "./format";
import { BUILTIN_TEMPLATES, createFromTemplate } from "../../stores/templates";
import { markdownToDoc } from "../editor/markdown";

const QUICK: { kind: PageKind | "database"; label: string; icon: IconName }[] = [
  { kind: "document", label: "Page", icon: "page" },
  { kind: "database", label: "Base de données", icon: "table" },
  { kind: "drawing", label: "Dessin", icon: "pen" },
  { kind: "mindmap", label: "Carte mentale", icon: "mindmap" },
  { kind: "folder", label: "Dossier", icon: "folder" },
];

const PRIORITY = ["", "basse", "moyenne", "haute"];

/** Ouvre la note du jour (dossier « Journal »), en la créant depuis le modèle si besoin. */
async function openJournal() {
  const { pages, openPage, upsertPage, fail } = useApp.getState();
  const title = journalTitle();
  const existing = pages.find((p) => p.trashedAt === null && p.kind === "document" && p.title === title);
  if (existing) return openPage(existing.id);
  try {
    let folder = pages.find((p) => p.trashedAt === null && p.kind === "folder" && p.parentId === null && p.title === "Journal");
    if (!folder) {
      folder = await api.pageCreate(null, "Journal", "folder");
      upsertPage(folder);
    }
    await createFromTemplate(BUILTIN_TEMPLATES.find((t) => t.key === "journal")!, folder.id);
  } catch (e) {
    fail(e);
  }
}

export function HomeView() {
  const { vault, pages, openPage, createPage, setView, setSearchOpen } = useApp();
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
      .agendaRange(toDateStr(today), toDateStr(addDays(today, 7)))
      .then((r) => alive && setEvents(r))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [eventsVersion]);

  const now = new Date();
  const live = pages.filter((p) => p.trashedAt === null && !p.isTemplate);
  const recent = [...live].filter((p) => p.kind !== "folder").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  const favorites = live.filter((p) => p.isFavorite);
  const agenda = useMemo(() => agendaDays(tasks, events, new Date()), [tasks, events]);
  const dueToday = agenda.overdue.length + (agenda.days[0]?.tasks.length ?? 0);
  const lastId = vault ? localStorage.getItem(lastPageKey(vault.id)) : null;
  const last = live.find((p) => p.id === lastId);
  const journalDone = live.some((p) => p.kind === "document" && p.title === journalTitle(now));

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
            {dueToday > 0 && ` · ${dueToday} tâche${dueToday > 1 ? "s" : ""} pour aujourd'hui`}
            {agenda.overdue.length > 0 && ` dont ${agenda.overdue.length} en retard`}
          </p>
        </div>
        <button className="btn small ghost" title="Personnaliser l'accueil" onClick={() => setView({ kind: "settings", tab: "home" })}>
          <Icon name="settings" size={14} /> Personnaliser
        </button>
      </header>

      {show("capture") && (
        <section className="home-capture" aria-label="Capture rapide">
          <QuickTask />
          <button className="btn capture-btn" onClick={() => setSearchOpen(true)} title="Rechercher (Ctrl K)">
            <Icon name="search" size={15} /> Rechercher
          </button>
          <button className={`btn capture-btn${journalDone ? "" : " primary"}`} onClick={openJournal} title={journalTitle(now)}>
            <Icon name="pen" size={15} /> Note du jour
          </button>
        </section>
      )}

      {show("resume") && last && (
        <button className="home-resume" onClick={() => openPage(last.id)}>
          <span className="muted small">Reprendre</span>
          <span className="tree-icon">{last.icon ?? <Icon name={kindIcon(last.kind)} size={15} />}</span>
          <span className="grow ellipsis">{displayTitle(last)}</span>
          <span className="muted small">modifiée {relativeTime(last.updatedAt)}</span>
          <Icon name="chevronRight" size={14} />
        </button>
      )}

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
                <Icon name="calendar" size={15} /> Cette semaine
              </h3>
              <span className="row">
                <button className="link-btn" onClick={() => setView({ kind: "tasks" })}>
                  Tâches
                </button>
                <button className="link-btn" onClick={() => setView({ kind: "calendar" })}>
                  Calendrier
                </button>
              </span>
            </div>
            {agenda.overdue.length > 0 && (
              <div className="agenda-day">
                <div className="agenda-label late">En retard</div>
                {agenda.overdue.map((t) => (
                  <TaskLine key={t.id} t={t} onToggle={(done) => updateTask(t.id, { done })} />
                ))}
              </div>
            )}
            {agenda.days.map((d, i) => (
              <div key={d.date.getTime()} className="agenda-day">
                <div className="agenda-label">{d.label}</div>
                {i === 0 && d.events.length === 0 && d.tasks.length === 0 && <p className="muted small">Rien de prévu aujourd'hui.</p>}
                {d.events.map((o) => (
                  <div key={o.eventId + o.start} className="home-event" style={{ ["--cal" as string]: o.color }}>
                    <span className="home-event-time">{o.allDay ? "Journée" : timeLabel(parseLocal(o.start))}</span>
                    <span className="home-event-title">{o.title || "Sans titre"}</span>
                    {o.location && <span className="muted small">{o.location}</span>}
                  </div>
                ))}
                {d.tasks.map((t) => (
                  <TaskLine key={t.id} t={t} onToggle={(done) => updateTask(t.id, { done })} />
                ))}
              </div>
            ))}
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

        {show("scratch") && vault && <Scratchpad vaultId={vault.id} />}
      </div>
      {HOME_BLOCKS.every((b) => homeHidden.includes(b.id)) && (
        <p className="muted small center">Tous les blocs sont masqués. Réactive-les dans Paramètres → Accueil.</p>
      )}
    </div>
  );
}

function TaskLine({ t, onToggle }: { t: Task; onToggle: (done: boolean) => void }) {
  return (
    <label className="home-task">
      <input type="checkbox" checked={t.done} onChange={(e) => onToggle(e.target.checked)} />
      <span className="grow">{t.title}</span>
      {t.priority > 0 && <span className={`prio prio-${t.priority}`} title={`Priorité ${PRIORITY[t.priority]}`}>{"!".repeat(t.priority)}</span>}
      {t.due && <span className="muted small">{dueLabel(t.due)}</span>}
    </label>
  );
}

/** Saisie en langage naturel : « Appeler Léa demain 14h !! ». */
function QuickTask() {
  const createTask = useAgenda((s) => s.createTask);
  const toast = useApp((s) => s.toast);
  const [text, setText] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const parsed = text.trim() ? parseQuickTask(text) : null;
  const submit = async () => {
    if (!parsed?.title) return;
    const t = await createTask({ title: parsed.title, notes: "", done: false, priority: parsed.priority, due: parsed.due, pageId: null });
    if (t) {
      setText("");
      toast(`Tâche ajoutée${parsed.due ? ` pour ${dueLabel(parsed.due)}` : ""}`);
      ref.current?.focus();
    }
  };
  return (
    <div className="quick-task">
      <Icon name="plus" size={16} />
      <input
        ref={ref}
        value={text}
        placeholder="Ajouter une tâche… ex. « Appeler Léa demain 14h !! »"
        aria-label="Ajouter une tâche"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void submit();
          if (e.key === "Escape") setText("");
        }}
      />
      {parsed && (
        <span className="quick-preview">
          {parsed.due ? dueLabel(parsed.due) : "sans date"}
          {parsed.priority > 0 && ` · priorité ${PRIORITY[parsed.priority]}`}
          <kbd>⏎</kbd>
        </span>
      )}
    </div>
  );
}

/** Bloc-notes : brouillon gardé sur cet ordinateur, transformable en page. */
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
          <Icon name="file" size={15} /> Bloc-notes
        </h3>
        {text.trim() && (
          <span className="row">
            <button className="link-btn" onClick={() => setText("")}>
              Effacer
            </button>
            <button className="link-btn" onClick={toPage}>
              Créer une page
            </button>
          </span>
        )}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Une idée, un numéro, une liste… La première ligne devient le titre si tu en fais une page. Markdown accepté."
        aria-label="Bloc-notes"
      />
    </section>
  );
}
