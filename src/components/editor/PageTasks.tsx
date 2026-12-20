import { useEffect, useMemo } from "react";
import { useAgenda } from "../../stores/agenda";
import { useApp } from "../../stores/app";
import { dueLabel } from "../agenda/dates";
import { t as tl } from "../../i18n";

/** Tâches du gestionnaire liées à cette page (créées depuis une sélection, par exemple). */
export function PageTasks({ pageId }: { pageId: string }) {
  const all = useAgenda((s) => s.tasks);
  const updateTask = useAgenda((s) => s.updateTask);
  const setView = useApp((s) => s.setView);
  useEffect(() => {
    if (!useAgenda.getState().tasks.length) void useAgenda.getState().loadTasks();
  }, []);
  const tasks = useMemo(
    () => all.filter((t) => t.pageId === pageId && !t.parentId).sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? "~").localeCompare(b.due ?? "~")),
    [all, pageId],
  );
  if (!tasks.length) return null;
  const open = tasks.filter((t) => !t.done).length;
  return (
    <section className="backlinks page-tasks">
      <h4>
        {tl("Tâches liées ·")} {open ? tl("{0} à faire", open) : tl("toutes faites")}
        <button className="link-btn" onClick={() => setView({ kind: "tasks" })}>
          {tl("Tout voir")}
        </button>
      </h4>
      {tasks.map((t) => (
        <div key={t.id} className={`day-item task${t.done ? " done" : ""}`}>
          <input type="checkbox" checked={t.done} aria-label={tl("Terminer « {0} »", t.title)} onChange={(e) => void updateTask(t.id, { done: e.target.checked })} />
          <span className="day-title">{t.title}</span>
          {t.due && <span className="day-time">{dueLabel(t.due)}</span>}
        </div>
      ))}
    </section>
  );
}
