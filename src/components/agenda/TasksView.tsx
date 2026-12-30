import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import type { Task } from "../../api/types";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { PageCheckboxes } from "./PageCheckboxes";
import { Icon } from "../common/Icon";
import { PagePicker } from "../common/PagePicker";
import { useCategories } from "../../stores/categories";
import { CategoryChips, CategoryIcon, CategoryPicker } from "../categories/CategoryPicker";
import { addDays, dueLabel, GROUP_LABELS, hasTime, nextMonday, parseQuickTask, rescheduleDue, taskGroup, toDateStr, type TaskGroup } from "./dates";
import { RepeatField } from "./RepeatField";
import { TaskNotes } from "./TaskNotes";
import { repeatLabel } from "./repeat";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { t as tl } from "../../i18n";

/** Préférence locale : montrer aussi les cases à cocher des pages. */
const SHOW_ALL_KEY = "carnet.tasks.showAll";

const GROUP_ORDER: TaskGroup[] = ["overdue", "today", "tomorrow", "week", "later", "none"];
export const PRIORITY_LABELS = [tl("Aucune"), tl("Basse"), tl("Moyenne"), tl("Haute")];

export function TaskCheck({ task }: { task: Task }) {
  const updateTask = useAgenda((s) => s.updateTask);
  return (
    <button
      className={`task-check${task.done ? " done" : ""}`}
      role="checkbox"
      aria-checked={task.done}
      title={task.done ? tl("Marquer comme à faire") : tl("Marquer comme terminée")}
      onClick={(e) => {
        e.stopPropagation();
        updateTask(task.id, { done: !task.done });
      }}
    >
      {task.done && <Icon name="check" size={12} />}
    </button>
  );
}

/** Actions rapides d'une tâche (clic droit) : reporter, prioriser, supprimer. */
export function taskMenuItems(task: Task): MenuItem[] {
  const { updateTask, deleteTask } = useAgenda.getState();
  const today = new Date();
  return [
    { icon: "sun", label: tl("Aujourd'hui"), onClick: () => void updateTask(task.id, { due: rescheduleDue(task.due, today) }) },
    { icon: "arrowRight", label: tl("Demain"), onClick: () => void updateTask(task.id, { due: rescheduleDue(task.due, addDays(today, 1)) }) },
    { icon: "calendar", label: tl("Lundi prochain"), onClick: () => void updateTask(task.id, { due: rescheduleDue(task.due, nextMonday(today)) }) },
    ...(task.due ? [{ icon: "close" as const, label: tl("Retirer l'échéance"), onClick: () => void updateTask(task.id, { due: null }) }] : []),
    task.priority === 3
      ? { icon: "flag", label: tl("Retirer la priorité"), onClick: () => void updateTask(task.id, { priority: 0 }) }
      : { icon: "flag", label: tl("Priorité haute"), onClick: () => void updateTask(task.id, { priority: 3 }) },
    {
      icon: "copy",
      label: tl("Dupliquer"),
      onClick: () =>
        void useAgenda
          .getState()
          .createTask({ title: task.title, notes: task.notes, done: false, priority: task.priority, due: task.due, pageId: task.pageId, parentId: task.parentId, rrule: task.rrule ?? null })
          .then((t) => t && useApp.getState().toast(task.notesLocked ? tl("Tâche dupliquée, sans ses notes verrouillées") : tl("Tâche dupliquée"))),
    },
    ...(task.pageId && useApp.getState().pages.some((p) => p.id === task.pageId && p.trashedAt === null)
      ? [{ icon: "page" as const, label: tl("Ouvrir la page liée"), onClick: () => useApp.getState().openPage(task.pageId!) }]
      : []),
    { icon: "trash", label: tl("Supprimer"), danger: true, onClick: () => void deleteTask(task.id) },
  ];
}

function TaskRow({ task, selected, onSelect, sub }: { task: Task; selected: boolean; onSelect: () => void; sub?: boolean }) {
  const { pages, openPage } = useApp();
  const allTasks = useAgenda((s) => s.tasks);
  const children = allTasks.filter((t) => t.parentId === task.id);
  const page = task.pageId ? pages.find((p) => p.id === task.pageId) : undefined;
  const group = taskGroup(task.due);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const items = taskMenuItems(task);
  return (
    <div
      className={`task-row${selected ? " selected" : ""}${task.done ? " is-done" : ""}${sub ? " sub" : ""}`}
      onClick={onSelect}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      {menu && (
        <span onClick={(e) => e.stopPropagation()}>
          <ContextMenu {...menu} items={items} onClose={() => setMenu(null)} />
        </span>
      )}
      <TaskCheck task={task} />
      <span className="task-title">{task.title}</span>
      <span className="task-meta">
        {children.length > 0 && (
          <span className="task-subcount" title={tl("Sous-tâches terminées")}>
            <Icon name="tasks" size={12} /> {children.filter((c) => c.done).length}/{children.length}
          </span>
        )}
        {task.notesLocked && (
          <span className="task-repeat" title={tl("Notes verrouillées")}>
            <Icon name="lock" size={12} />
          </span>
        )}
        {task.rrule && (
          <span className="task-repeat" title={repeatLabel(task.rrule)}>
            <Icon name="repeat" size={12} />
          </span>
        )}
        <CategoryChips itemType="task" itemId={task.id} max={2} />
        {task.priority > 0 && (
          <span className={`prio p${task.priority}`} title={tl("Priorité {0}", PRIORITY_LABELS[task.priority].toLowerCase())}>
            {"!".repeat(task.priority)}
          </span>
        )}
        {page && (
          <button
            className="task-page"
            title={tl("Ouvrir la page liée")}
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
  const openPage = useApp((s) => s.openPage);
  const [title, setTitle] = useState(task.title);
  useEffect(() => {
    setTitle(task.title);
  }, [task.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const date = task.due ? task.due.slice(0, 10) : "";
  const time = task.due && hasTime(task.due) ? task.due.slice(11, 16) : "";
  const setDue = (d: string, t: string) => updateTask(task.id, { due: d ? (t ? `${d}T${t}:00` : d) : null });

  return (
    <aside className="side-panel task-detail">
      <div className="ai-head">
        <span className="row">
          <TaskCheck task={task} /> {tl("Tâche")}
        </span>
        <button className="icon-btn" title={tl("Fermer")} onClick={onClose}>
          <Icon name="close" size={15} />
        </button>
      </div>
      <input
        className="input big"
        value={title}
        aria-label={tl("Titre")}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title.trim() && title !== task.title && updateTask(task.id, { title })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <div className="form-grid">
        <label htmlFor="task-date">{tl("Échéance")}</label>
        <div className="row task-when">
          <input id="task-date" type="date" className="input" value={date} onChange={(e) => setDue(e.target.value, time)} />
          <input type="time" className="input" value={time} disabled={!date} aria-label={tl("Heure")} onChange={(e) => setDue(date, e.target.value)} />
        </div>
        <label htmlFor="task-prio">{tl("Priorité")}</label>
        <select id="task-prio" className="input" value={task.priority} onChange={(e) => updateTask(task.id, { priority: Number(e.target.value) })}>
          {PRIORITY_LABELS.map((l, i) => (
            <option key={l} value={i}>
              {l}
            </option>
          ))}
        </select>
        <label htmlFor="task-repeat">{tl("Répéter")}</label>
        <RepeatField
          key={task.id}
          id="task-repeat"
          rule={task.rrule}
          date={date}
          timed={!!time}
          disabled={!task.due}
          title={task.due ? undefined : tl("Choisis d'abord une échéance")}
          onChange={(rrule) => updateTask(task.id, { rrule })}
        />
        <label>{tl("Catégories")}</label>
        <CategoryPicker itemType="task" itemId={task.id} label={tl("Ajouter")} />
        <label htmlFor="task-page">{tl("Page liée")}</label>
        <div className="row">
          <PagePicker id="task-page" value={task.pageId} onChange={(pageId) => updateTask(task.id, { pageId })} />
          {task.pageId && (
            <button className="icon-btn" title={tl("Ouvrir la page")} onClick={() => openPage(task.pageId!)}>
              <Icon name="link" size={14} />
            </button>
          )}
        </div>
      </div>
      {!task.parentId && <Subtasks parent={task} />}
      <TaskNotes key={task.id} task={task} />
      <div className="row end">
        <button
          className="btn ghost danger-text"
          onClick={() => {
            deleteTask(task.id);
            onClose();
          }}
        >
          {tl("Supprimer la tâche")}
        </button>
      </div>
    </aside>
  );
}

function Subtasks({ parent }: { parent: Task }) {
  const { tasks, createTask, updateTask, deleteTask } = useAgenda();
  const [text, setText] = useState("");
  const kids = tasks.filter((t) => t.parentId === parent.id).sort((a, b) => a.position - b.position);
  const add = async () => {
    const title = text.trim();
    if (!title) return;
    await createTask({ title, notes: "", done: false, priority: 0, due: null, pageId: null, parentId: parent.id, rrule: null });
    setText("");
  };
  return (
    <div className="subtasks">
      <div className="field-label">
        {tl("Sous-tâches")} {kids.length > 0 && `· ${kids.filter((k) => k.done).length}/${kids.length}`}
      </div>
      {kids.map((k) => (
        <div key={k.id} className={`subtask${k.done ? " is-done" : ""}`}>
          <TaskCheck task={k} />
          <input
            className="subtask-title"
            defaultValue={k.title}
            aria-label={tl("Sous-tâche")}
            onBlur={(e) => e.target.value.trim() && e.target.value !== k.title && updateTask(k.id, { title: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
          <button className="icon-btn tiny" title={tl("Supprimer")} onClick={() => deleteTask(k.id)}>
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
      <div className="subtask add">
        <Icon name="plus" size={13} className="muted" />
        <input
          className="subtask-title"
          value={text}
          placeholder={tl("Ajouter une sous-tâche")}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
      </div>
    </div>
  );
}

/** Lignes d'une liste collée, débarrassées des puces et cases Markdown (« - [ ] », « * », « 1. »). */
export function pastedTaskLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*+•]\s+)?(?:\[[ xX]\]\s+)?(?:\d+[.)]\s+)?/, "").trim())
    .filter(Boolean);
}

export function QuickAdd({ due, pageId, autoFocus, categoryId, initial = "" }: { due?: string; pageId?: string; autoFocus?: boolean; categoryId?: string; initial?: string }) {
  const createTask = useAgenda((s) => s.createTask);
  const setItem = useCategories((s) => s.setItem);
  const [text, setText] = useState(initial);
  const parsed = useMemo(() => parseQuickTask(text), [text]);
  const submit = async () => {
    if (!parsed.title) return;
    const t = await createTask({ title: parsed.title, notes: "", done: false, priority: parsed.priority, due: parsed.due ?? due ?? null, pageId: pageId ?? null, rrule: parsed.rrule ?? null });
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
        placeholder={tl("Ajouter une tâche… ex. « Appeler Léa demain 14h ! »")}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
        onPaste={(e) => {
          // Une liste collée (plusieurs lignes) devient autant de tâches.
          const lines = pastedTaskLines(e.clipboardData.getData("text/plain"));
          if (lines.length < 2) return;
          e.preventDefault();
          void (async () => {
            for (const line of lines) {
              const p = parseQuickTask(line);
              if (!p.title) continue;
              const t = await createTask({ title: p.title, notes: "", done: false, priority: p.priority, due: p.due ?? due ?? null, pageId: pageId ?? null, rrule: p.rrule ?? null });
              if (t && categoryId) await setItem("task", t.id, [categoryId]);
            }
            useApp.getState().toast(tl("{0} tâches ajoutées", lines.length));
          })();
        }}
      />
      {text && (parsed.due || parsed.priority > 0 || parsed.rrule) && (
        <span className="quick-hint">
          {parsed.due && dueLabel(parsed.due)}
          {parsed.priority > 0 && tl(" · priorité {0}", PRIORITY_LABELS[parsed.priority].toLowerCase())}
          {parsed.rrule && ` · ${repeatLabel(parsed.rrule).toLowerCase()}`}
        </span>
      )}
    </div>
  );
}

/** Exemples d'une liste vide : un clic remplit le champ, Entrée ajoute la tâche. */
const EXAMPLES = [tl("Appeler Léa demain 14h"), tl("Sport tous les lundis"), tl("Rendre le dossier vendredi !!")];

export function TasksView() {
  const { tasks: allTasks, loadTasks } = useAgenda();
  const { categories, byType } = useCategories();
  const [filter, setFilter] = useState<string | null>(null);
  const tasks = filter ? allTasks.filter((t) => (byType.task[t.id] ?? []).includes(filter)) : allTasks;
  const [tab, setTab] = useState<"todo" | "done">("todo");
  /** Tâches de l'onglet par catégorie. Le filtre n'est proposé que s'il y a de quoi filtrer. */
  const inTab = allTasks.filter((t) => t.done === (tab === "done") && !(t.parentId && allTasks.some((p) => p.id === t.parentId)));
  const filters = categories.map((c) => ({ c, n: inTab.filter((t) => (byType.task[t.id] ?? []).includes(c.id)).length })).filter(({ c, n }) => n > 0 || c.id === filter);
  const [example, setExample] = useState("");
  const [showAll, setShowAll] = useState(() => localStorage.getItem(SHOW_ALL_KEY) === "1");
  const [boxCount, setBoxCount] = useState(0);
  // Les cases des pages n'ont pas de catégorie : elles sortent de la liste dès qu'on filtre.
  const withBoxes = showAll && !filter;
  const [selected, setSelected] = useState<string | null>(null);
  // Tâche choisie dans la recherche : on montre sa liste et son détail.
  const view = useApp((s) => s.view);
  useEffect(() => {
    if (view.kind !== "tasks" || !view.id) return;
    const target = useAgenda.getState().tasks.find((t) => t.id === view.id);
    if (!target) return;
    setFilter(null);
    setTab(target.done ? "done" : "todo");
    setSelected(target.id);
    requestAnimationFrame(() => document.querySelector(".task-row.selected")?.scrollIntoView({ block: "nearest" }));
  }, [view]);
  const [, tick] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  /** Tâches en retard → aujourd'hui, en gardant leur heure s'il y en a une. */
  const postponeAll = async (items: Task[]) => {
    const today = toDateStr(new Date());
    const { updateTask } = useAgenda.getState();
    for (const t of items) if (t.due) await updateTask(t.id, { due: hasTime(t.due) ? `${today}T${t.due.split("T")[1]}` : today });
    useApp.getState().toast(tl("{0} tâches reportées à aujourd'hui", items.length));
  };

  useEffect(() => {
    loadTasks();
    // Les groupes (« en retard », « aujourd'hui ») changent avec l'heure.
    const t = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(t);
  }, [loadTasks]);

  const isChild = (t: Task) => !!t.parentId && allTasks.some((p) => p.id === t.parentId);
  const childrenOf = (id: string, done: boolean) => allTasks.filter((t) => t.parentId === id && t.done === done);
  const todo = tasks.filter((t) => !t.done && !isChild(t));
  const done = tasks.filter((t) => t.done && !isChild(t)).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const groups = GROUP_ORDER.map((g) => ({ g, items: todo.filter((t) => taskGroup(t.due) === g) })).filter((x) => x.items.length);
  // Le panneau suit la liste affichée : une tâche terminée n'y reste pas ouverte sous « À faire », ni l'inverse.
  const picked = tasks.find((t) => t.id === selected);
  const parent = picked?.parentId ? allTasks.find((t) => t.id === picked.parentId) : undefined;
  const sel = picked && (parent ?? picked).done === (tab === "done") ? picked : undefined;

  // Clavier : ↑ ↓ pour parcourir, Espace pour cocher, Suppr pour supprimer, Échap pour fermer le détail.
  const visible = tab === "todo" ? groups.flatMap(({ items }) => items.flatMap((t) => [t, ...childrenOf(t.id, false)])) : done;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || useApp.getState().pane === "side" || document.querySelector(".modal-backdrop, .menu")) return;
      const t = e.target as HTMLElement | null;
      const inQuickAdd = t?.classList.contains("quick-input") && !(t as HTMLInputElement).value;
      if (t && !inQuickAdd && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (inQuickAdd && e.key !== "ArrowDown") return;
      const list = visibleRef.current;
      const i = list.findIndex((x) => x.id === selected);
      const cur = i >= 0 ? list[i] : undefined;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const next = list[Math.max(0, Math.min(list.length - 1, i < 0 ? 0 : i + (e.key === "ArrowDown" ? 1 : -1)))];
        if (!next) return;
        if (inQuickAdd) t!.blur();
        setSelected(next.id);
        requestAnimationFrame(() => document.querySelector(".task-row.selected")?.scrollIntoView({ block: "nearest" }));
      } else if (e.key === " " && cur && !(t?.closest("button, a") && !t.closest(".task-row"))) {
        void useAgenda.getState().updateTask(cur.id, { done: !cur.done });
      } else if (e.key === "Delete" && cur) {
        const after = list[i + 1] ?? list[i - 1];
        void useAgenda.getState().deleteTask(cur.id);
        setSelected(after?.id ?? null);
      } else if (e.key.toLowerCase() === "n" && !e.shiftKey) {
        document.querySelector<HTMLInputElement>(".agenda-body .quick-input")?.focus();
      } else if (e.key === "Escape" && cur) {
        setSelected(null);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const clearDone = async () => {
    const n = await api.taskClearDone().catch(useApp.getState().fail);
    if (typeof n === "number") useApp.getState().toast(tl("{0} tâche(s) supprimée(s)", n));
    await loadTasks();
  };

  const filterChips = filters.length > 0 && (
    <div className="cat-filter" role="group" aria-label={tl("Filtrer par catégorie")}>
      <button className={`chip${filter === null ? " on" : ""}`} aria-pressed={filter === null} onClick={() => setFilter(null)}>
        {tl("Toutes")} <span className="count">{inTab.length}</span>
      </button>
      {filters.map(({ c, n }) => (
        <button key={c.id} className={`chip${filter === c.id ? " on" : ""}`} aria-pressed={filter === c.id} onClick={() => setFilter(filter === c.id ? null : c.id)}>
          <CategoryIcon c={c} size={13} /> {c.name} <span className="count">{n}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className={`agenda-page${sel ? " with-panel" : ""}`}>
      <header className="page-topbar">
        <nav className="crumbs">
          <span className="crumb current">{tl("Tâches")}</span>
        </nav>
      </header>
      <div className="agenda-body" ref={ref}>
        <div className="agenda-head">
          <h1>{tl("Tâches")}</h1>
          <div className="segmented">
            <button className={tab === "todo" ? "on" : ""} onClick={() => setTab("todo")}>
              {tl("À faire")} <span className="count">{todo.length + (withBoxes ? boxCount : 0)}</span>
            </button>
            <button className={tab === "done" ? "on" : ""} onClick={() => setTab("done")}>
              {tl("Terminées")} <span className="count">{done.length}</span>
            </button>
          </div>
        </div>
        {tab === "todo" ? (
          <>
            <QuickAdd key={example} initial={example} autoFocus categoryId={filter ?? undefined} />
            <div className="task-bar">
              {filterChips}
              {!filter && (
                <label className="switch-row" title={tl("Ajoute les cases à cocher écrites dans tes pages")}>
                  {tl("Avec les cases de mes pages")}
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    checked={showAll}
                    onChange={(e) => {
                      localStorage.setItem(SHOW_ALL_KEY, e.target.checked ? "1" : "0");
                      setShowAll(e.target.checked);
                    }}
                  />
                </label>
              )}
            </div>
            {groups.length === 0 && !(withBoxes && boxCount > 0) && (
              <div className="empty-state tasks-empty">
                <span className="empty-mark">
                  <Icon name="check" size={22} />
                </span>
                <strong>{tl("Rien à faire pour l'instant.")}</strong>
                <p>{tl("Écris une tâche au-dessus. La date, la répétition et la priorité se comprennent toutes seules :")}</p>
                <div className="row wrap">
                  {EXAMPLES.map((x) => (
                    <button key={x} className="chip" onClick={() => setExample(x)}>
                      {x}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {groups.map(({ g, items }) => (
              <section key={g} className="task-group">
                <h4 className={`side-heading${g === "overdue" ? " late" : ""}`}>
                  {GROUP_LABELS[g]} <span className="count">{items.length}</span>
                  {g === "overdue" && items.length > 1 && (
                    <button className="link-btn group-action" onClick={() => void postponeAll(items)} title={tl("Garder l'heure, changer le jour")}>
                      {tl("Tout reporter à aujourd'hui")}
                    </button>
                  )}
                </h4>
                {items.map((t) => (
                  <div key={t.id}>
                    <TaskRow task={t} selected={t.id === selected} onSelect={() => setSelected(t.id)} />
                    {childrenOf(t.id, false).map((c) => (
                      <TaskRow key={c.id} task={c} sub selected={c.id === selected} onSelect={() => setSelected(c.id)} />
                    ))}
                  </div>
                ))}
              </section>
            ))}
            {withBoxes && <PageCheckboxes onCount={setBoxCount} />}
          </>
        ) : (
          <>
            <div className="task-bar">
              {filterChips}
              {done.length > 0 && !filter && (
                <button className="btn ghost small task-clear" onClick={clearDone}>
                  {tl("Supprimer les tâches terminées")}
                </button>
              )}
            </div>
            {done.length === 0 && (
              <div className="empty-state tasks-empty">
                <strong>{tl("Aucune tâche terminée.")}</strong>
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
