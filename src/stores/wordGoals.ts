import { create } from "zustand";

/** Objectif de mots par page (article, dissertation, chapitre…). */
const KEY = "carnet.wordGoals";

export function parseGoal(input: string): number | null {
  const n = Number(input.replace(/[\s  ]/g, "").replace(/mots?$/i, ""));
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.round(n), 1_000_000) : null;
}

function load(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === "number" && n > 0)) as Record<string, number>;
  } catch {
    return {};
  }
}

interface WordGoalStore {
  goals: Record<string, number>;
  /** null retire l'objectif. */
  setGoal: (id: string, goal: number | null) => void;
}

export const useWordGoals = create<WordGoalStore>((set, get) => ({
  goals: load(),
  setGoal: (id, goal) => {
    const goals = { ...get().goals };
    if (goal) goals[id] = goal;
    else delete goals[id];
    try {
      localStorage.setItem(KEY, JSON.stringify(goals));
    } catch {
      /* stockage indisponible : l'objectif reste en mémoire */
    }
    set({ goals });
  },
}));
