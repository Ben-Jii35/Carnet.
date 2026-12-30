import { useEffect, useMemo, useState } from "react";
import type { Occurrence, Task } from "../../api/types";
import { ContextMenu } from "../common/ContextMenu";
import { taskMenuItems } from "../agenda/TasksView";
import { useAgenda } from "../../stores/agenda";
import { agendaRange } from "../../stores/dbDates";
import { useApp } from "../../stores/app";
import { addDays, hasTime, parseLocal, sameDay, timeLabel, toDateStr } from "../agenda/dates";
import { t as tl } from "../../i18n";

/** En tête d'une note du jour : les événements et les tâches de ce jour-là. */
export function DayAgenda({ day }: { day: Date }) {
  const allTasks = useAgenda((s) => s.tasks);
  const updateTask = useAgenda((s) => s.updateTask);
  const eventsVersion = useAgenda((s) => s.eventsVersion);
  const setView = useApp((s) => s.setView);
  const openPage = useApp((s) => s.openPage);
  const [events, setEvents] = useState<Occurrence[]>([]);
  const [menu, setMenu] = useState<{ x: number; y: number; task: Task } | null>(null);
  const key = toDateStr(day);

  useEffect(() => {
    if (!useAgenda.getState().tasks.length) void useAgenda.getState().loadTasks();
  }, []);
  useEffect(() => {
    let alive = true;
    const d = parseLocal(key);
    agendaRange(key, toDateStr(addDays(d, 1)))
      .then((r) => alive && setEvents(r.filter((o) => sameDay(parseLocal(o.start), d) || o.allDay)))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [key, eventsVersion]);

  const tasks = useMemo(
    () => allTasks.filter((t) => !t.parentId && t.due && sameDay(parseLocal(t.due), parseLocal(key))).sort((a, b) => Number(a.done) - Number(b.done) || b.priority - a.priority),
    [allTasks, key],
  );
  if (!events.length && !tasks.length) return null;

  return (
    <div className="day-agenda">
      {events.map((o) => (
        <button key={o.eventId + o.start} className="day-item event" onClick={() => (o.row ? openPage(o.pageId!) : setView({ kind: "calendar" }))} title={o.row ? o.location : tl("Ouvrir le calendrier")}>
          <span className="day-bar" style={{ background: o.color }} />
          <span className="day-time">{o.allDay ? tl("Journée") : timeLabel(parseLocal(o.start))}</span>
          <span className="day-title">{o.title}</span>
        </button>
      ))}
      {tasks.map((t) => (
        <div
          key={t.id}
          className={`day-item task${t.done ? " done" : ""}`}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY, task: t });
          }}
        >
          <input type="checkbox" checked={t.done} aria-label={tl("Terminer « {0} »", t.title)} onChange={(e) => void updateTask(t.id, { done: e.target.checked })} />
          {t.due && hasTime(t.due) && <span className="day-time">{timeLabel(parseLocal(t.due))}</span>}
          <span className="day-title">{t.title}</span>
        </div>
      ))}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={taskMenuItems(menu.task)} onClose={() => setMenu(null)} />}
    </div>
  );
}
