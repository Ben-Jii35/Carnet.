import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import type { Task } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Icon } from "../common/Icon";
import { useCategories } from "../../stores/categories";
import { CategoryChips, CategoryPicker } from "../categories/CategoryPicker";
import { dueLabel, GROUP_LABELS, hasTime, parseQuickTask, taskGroup, type TaskGroup } from "./dates";

const GROUP_ORDER: TaskGroup[] = ["overdue", "today", "tomorrow", "week", "later", "none"];
export const PRIORITY_LABELS = ["Aucune", "Basse", "Moyenne", "Haute"];

export function TaskCheck({ task }: { task: Task }) {
  const updateTask = useAgenda((s) => s.updateTask);
  return (
    <button
      className={`task-check${task.done ? " done" : ""}`}
      role="checkbox"
      aria-checked={task.done}
      title={task.done ? "Marquer comme à faire" : "Marquer comme terminée"}
      onClick={(e) => {
        e.stopPropagation();
        updateTask(task.id, { done: !task.done });
      }}
    >
      {task.done && <Icon name="check" size={12} />}
    </button>
  );
}

function TaskRow({ task, selected, onSelect }: { task: Task; selected: boolean; onSelect: () => void }) {
  const { pages, openPage } = useApp();
  const page = task.pageId ? pages.find((p) => p.id === task.pageId) : undefined;
  const group = taskGroup(task.due);
  return (
    <div className={`task-row${selected ? " selected" : ""}${task.done ? " is-done" : ""}`} onClick={onSelect}>
      <TaskCheck task={task} />
      <span className="task-title">{task.title}</span>
      <span className="task-meta">
        <CategoryChips itemType="task" itemId={task.id} max={2} />
        {task.priority > 0 && (
          <span className={`prio p${task.priority}`} title={`Priorité ${PRIORITY_LABELS[task.priority].toLowerCase()}`}>
            {"!".repeat(task.priority)}
          </span>
        )}
        {page && (
          <button
            className="task-page"
            title="Ouvrir la page liée"
            onClick={(e) => {
              e.stopPropagation();
              openPage(page.id);
            }}
          >
            <Icon name="link" size={12} />
            {displayTitle(page)}
          </button>
        )}
        {task.due && <span className={`task-due${!task.done && group === "overdue" ? " late" : ""}`}>{dueLabel(task.due)}</span>}
      </span>
    </div>
  );
}

export function TaskDetail({ task, onClose }: { task: Task; onClose: () => void }) {
  const { updateTask, deleteTask } = useAgenda();
  const { pages, openPage } = useApp();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  useEffect(() => {
    setTitle(task.title);
    setNotes(task.notes);
  }, [task.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const date = task.due ? task.due.slice(0, 10) : "";
  const time = task.due && hasTime(task.due) ? task.due.slice(11, 16) : "";
  const setDue = (d: string, t: string) => updateTask(task.id, { due: d ? (t ? `${d}T${t}:00` : d) : null });
  const choices = pages
    .filter((p) => p.trashedAt === null && p.kind !== "folder")
    .sort((a, b) => displayTitle(a).localeCompare(displayTitle(b), "fr"));

  return (
    <aside className="side-panel task-detail">
      <div className="ai-head">
        <span className="row">
          <TaskCheck task={task} /> Tâche
        </span>
        <button className="icon-btn" title="Fermer" onClick={onClose}>
          <Icon name="close" size={15} />
        </button>
      </div>
      <input
        className="input big"
        value={title}
        aria-label="Titre"
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title.trim() && title !== task.title && updateTask(task.id, { title })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <div className="form-grid">
        <label htmlFor="task-date">Échéance</label>
        <div className="row">
          <input id="task-date" type="date" className="input" value={date} onChange={(e) => setDue(e.target.value, time)} />
          <input type="time" className="input" value={time} disabled={!date} aria-label="Heure" onChange={(e) => setDue(date, e.target.value)} />
        </div>
        <label htmlFor="task-prio">Priorité</label>
        <select id="task-prio" className="input" value={task.priority} onChange={(e) => updateTask(task.id, { priority: Number(e.target.value) })}>
          {PRIORITY_LABELS.map((l, i) => (
            <option key={l} value={i}>
              {l}
            </option>
          ))}
        </select>
        <label>Catégories</label>
        <CategoryPicker itemType="task" itemId={task.id} label="Ajouter" />
        <label htmlFor="task-page">Page liée</label>
        <div className="row">
          <select id="task-page" className="input grow" value={task.pageId ?? ""} onChange={(e) => updateTask(task.id, { pageId: e.target.value || null })}>
            <option value="">Aucune</option>
            {choices.map((p) => (
              <option key={p.id} value={p.id}>
                {displayTitle(p)}
              </option>
            ))}
          </select>
          {task.pageId && (
            <button className="icon-btn" title="Ouvrir la page" onClick={() => openPage(task.pageId!)}>
              <Icon name="link" size={14} />
            </button>
          )}
        </div>
      </div>
      <textarea
        className="input notes"
        placeholder="Notes"
        value={notes}
        rows={6}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={() => notes !== task.notes && updateTask(task.id, { notes })}
      />
      <div className="row end">
        <button
          className="btn ghost danger-text"
          onClick={() => {
            deleteTask(task.id);
            onClose();
          }}
        >
          Supprimer la tâche
        </button>
      </div>
    </aside>
  );
}

export function QuickAdd({ due, pageId, autoFocus, categoryId }: { due?: string; pageId?: string; autoFocus?: boolean; categoryId?: string }) {
  const createTask = useAgenda((s) => s.createTask);
  const setItem = useCategories((s) => s.setItem);
  const [text, setText] = useState("");
  const parsed = useMemo(() => parseQuickTask(text), [text]);
  const submit = async () => {
    if (!parsed.title) return;
    const t = await createTask({ title: parsed.title, notes: "", done: false, priority: parsed.priority, due: parsed.due ?? due ?? null, pageId: pageId ?? null });
    // Dans une vue filtrée, la nouvelle tâche prend la catégorie affichée.
    if (t && categoryId) await setItem("task", t.id, [categoryId]);
    setText("");
  };
  return (
    <div className="quick-add">
      <Icon name="plus" size={15} className="muted" />
      <input
        className="quick-input"
        value={text}
        autoFocus={autoFocus}
        placeholder="Ajouter une tâche… ex. « Appeler Léa demain 14h ! »"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
      />
      {text && (parsed.due || parsed.priority > 0) && (
        <span className="quick-hint">
          {parsed.due && dueLabel(parsed.due)}
          {parsed.priority > 0 && ` · priorité ${PRIORITY_LABELS[parsed.priority].toLowerCase()}`}
        </span>
      )}
    </div>
  );
}

export function TasksView() {
  const { tasks: allTasks, loadTasks } = useAgenda();
  const { categories, byType } = useCategories();
  const [filter, setFilter] = useState<string | null>(null);
  const tasks = filter ? allTasks.filter((t) => (byType.task[t.id] ?? []).includes(filter)) : allTasks;
  const [tab, setTab] = useState<"todo" | "done">("todo");
  const [selected, setSelected] = useState<string | null>(null);
  const [, tick] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadTasks();
    // Les groupes (« en retard », « aujourd'hui ») changent avec l'heure.
    const t = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(t);
  }, [loadTasks]);

  const todo = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const groups = GROUP_ORDER.map((g) => ({ g, items: todo.filter((t) => taskGroup(t.due) === g) })).filter((x) => x.items.length);
  const sel = tasks.find((t) => t.id === selected);

  const clearDone = async () => {
    const n = await api.taskClearDone().catch(useApp.getState().fail);
    if (typeof n === "number") useApp.getState().toast(`${n} tâche(s) supprimée(s)`);
    await loadTasks();
  };

  return (
    <div className={`agenda-page${sel ? " with-panel" : ""}`}>
      <header className="page-topbar">
        <nav className="crumbs">
          <span className="crumb current">Tâches</span>
        </nav>
      </header>
      <div className="agenda-body" ref={ref}>
        <div className="agenda-head">
          <h1>Tâches</h1>
          <div className="segmented">
            <button className={tab === "todo" ? "on" : ""} onClick={() => setTab("todo")}>
              À faire <span className="count">{todo.length}</span>
            </button>
            <button className={tab === "done" ? "on" : ""} onClick={() => setTab("done")}>
              Terminées <span className="count">{done.length}</span>
            </button>
          </div>
        </div>
        {categories.length > 0 && (
          <div className="cat-filter">
            <button className={`chip${filter === null ? " on" : ""}`} onClick={() => setFilter(null)}>
              Toutes
            </button>
            {categories.filter((c) => c.tasks > 0 || c.id === filter).map((c) => (
              <button key={c.id} className={`chip${filter === c.id ? " on" : ""}`} onClick={() => setFilter(filter === c.id ? null : c.id)}>
                <span className="cat-dot" style={{ ["--cat" as string]: c.color }} /> {c.name}
              </button>
            ))}
          </div>
        )}
        {tab === "todo" ? (
          <>
            <QuickAdd autoFocus categoryId={filter ?? undefined} />
            {groups.length === 0 && <p className="muted pad">Rien à faire pour l'instant.</p>}
            {groups.map(({ g, items }) => (
              <section key={g} className="task-group">
                <h4 className={`side-heading${g === "overdue" ? " late" : ""}`}>
                  {GROUP_LABELS[g]} <span className="count">{items.length}</span>
                </h4>
                {items.map((t) => (
                  <TaskRow key={t.id} task={t} selected={t.id === selected} onSelect={() => setSelected(t.id)} />
                ))}
              </section>
            ))}
          </>
        ) : (
          <>
            {done.length === 0 ? (
              <p className="muted pad">Aucune tâche terminée.</p>
            ) : (
              <div className="row end">
                <button className="btn ghost small" onClick={clearDone}>
                  Supprimer les tâches terminées
                </button>
              </div>
            )}
            {done.map((t) => (
              <TaskRow key={t.id} task={t} selected={t.id === selected} onSelect={() => setSelected(t.id)} />
            ))}
          </>
        )}
      </div>
      {sel && <TaskDetail task={sel} onClose={() => setSelected(null)} />}
    </div>
  );
}
