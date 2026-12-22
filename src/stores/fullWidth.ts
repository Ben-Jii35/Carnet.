import { create } from "zustand";
import type { PageMeta } from "../api/types";

/** Pages affichées sur toute la largeur. Seuls les choix faits à la main sont gardés. */
const KEY = "carnet.fullWidth";

function load(): Record<string, boolean> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === "boolean"));
  } catch {
    return {};
  }
}

interface FullWidthStore {
  choices: Record<string, boolean>;
  set: (id: string, full: boolean) => void;
}

export const useFullWidth = create<FullWidthStore>((set, get) => ({
  choices: load(),
  set: (id, full) => {
    const choices = { ...get().choices, [id]: full };
    try {
      localStorage.setItem(KEY, JSON.stringify(choices));
    } catch {
      /* stockage indisponible : l'état reste en mémoire */
    }
    set({ choices });
  },
}));

/** Une base de données prend toute la largeur par défaut, les autres pages non. */
export const isFullWidth = (choices: Record<string, boolean>, page: Pick<PageMeta, "id" | "kind">) => choices[page.id] ?? page.kind === "database";
