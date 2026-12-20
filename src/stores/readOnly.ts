import { create } from "zustand";

/** Pages en lecture seule : protège une note terminée contre les modifications accidentelles. */
const KEY = "carnet.readOnly";

function load(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface ReadOnlyStore {
  ids: string[];
  toggle: (id: string) => void;
}

export const useReadOnly = create<ReadOnlyStore>((set, get) => ({
  ids: load(),
  toggle: (id) => {
    const cur = get().ids;
    const ids = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    try {
      localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      /* stockage indisponible : l'état reste en mémoire */
    }
    set({ ids });
  },
}));
