import { create } from "zustand";
import { api } from "../api";
import type { Calendar, Task, TaskInput } from "../api/types";
import { useApp } from "./app";
import { dueLabel } from "../components/agenda/dates";
import { t as tl } from "../i18n";

export const taskInput = (t: Task): TaskInput => ({
  title: t.title,
  notes: t.notes,
  done: t.done,
  priority: t.priority,
  due: t.due,
  pageId: t.pageId,
  parentId: t.parentId,
  rrule: t.rrule,
});

interface AgendaStore {
  tasks: Task[];
  calendars: Calendar[];
  /** Incrémenté à chaque changement d'événement : les vues rechargent leur plage. */
  eventsVersion: number;
  loadTasks: () => Promise<void>;
  loadCalendars: () => Promise<void>;
  createTask: (t: TaskInput) => Promise<Task | undefined>;
  updateTask: (id: string, patch: Partial<TaskInput>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  bumpEvents: () => void;
}

export const useAgenda = create<AgendaStore>((set, get) => ({
  tasks: [],
  calendars: [],
  eventsVersion: 0,
  loadTasks: async () => {
    try {
      set({ tasks: await api.tasksList() });
    } catch (e) {
      useApp.getState().fail(e);
    }
  },
  loadCalendars: async () => {
    try {
      set({ calendars: await api.calendarsList() });
    } catch (e) {
      useApp.getState().fail(e);
    }
  },
  createTask: async (t) => {
    try {
      const task = await api.taskCreate(t);
      await get().loadTasks();
      return task;
    } catch (e) {
      useApp.getState().fail(e);
    }
  },
  updateTask: async (id, patch) => {
    const cur = get().tasks.find((t) => t.id === id);
    if (!cur) return;
    const next = { ...taskInput(cur), ...patch };
    // Mise à jour optimiste : la case cochée réagit tout de suite.
    set({ tasks: get().tasks.map((t) => (t.id === id ? { ...t, ...next } : t)) });
    try {
      const saved = await api.taskUpdate(id, next);
      set({ tasks: get().tasks.map((t) => (t.id === id ? saved : t)) });
      // Tâche répétée : elle repart à l'échéance suivante et ses sous-tâches sont remises à faire.
      if (patch.done && !saved.done && saved.rrule) {
        await get().loadTasks();
        if (saved.due) useApp.getState().toast(tl("Tâche répétée : prochaine échéance {0}", dueLabel(saved.due)));
      }
    } catch (e) {
      useApp.getState().fail(e);
      await get().loadTasks();
    }
  },
  deleteTask: async (id) => {
    const gone = get().tasks.filter((t) => t.id === id || t.parentId === id);
    set({ tasks: get().tasks.filter((t) => t.id !== id && t.parentId !== id) });
    let categories: Record<string, string[]> = {};
    try {
      categories = await api.categoriesAssignments("task");
      await api.taskDelete(id);
    } catch (e) {
      useApp.getState().fail(e);
      return;
    }
    const main = gone.find((t) => t.id === id);
    if (!main) return;
    // « Annuler » recrée la tâche et ses sous-tâches (nouveaux identifiants).
    useApp.getState().toast(tl("Tâche supprimée"), "info", {
      label: tl("Annuler"),
      run: () =>
        void (async () => {
          try {
            const recreate = async (old: Task, parentId = old.parentId) => {
              const back = await api.taskCreate({ ...taskInput(old), parentId });
              if (categories[old.id]?.length) await api.itemCategoriesSet("task", back.id, categories[old.id]);
              return back;
            };
            const back = await recreate(main);
            for (const c of gone.filter((t) => t.parentId === id)) await recreate(c, back.id);
            await get().loadTasks();
          } catch (e) {
            useApp.getState().fail(e);
          }
        })(),
    });
  },
  bumpEvents: () => set({ eventsVersion: get().eventsVersion + 1 }),
}));
