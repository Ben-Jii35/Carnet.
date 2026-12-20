// Navigation de l'app téléphone : un onglet (barre du bas) et une pile d'écrans par-dessus.
import { create } from "zustand";

export type Tab = "home" | "pages" | "search" | "tasks" | "settings";
export type Screen = { kind: "page"; id: string } | { kind: "folder"; id: string };

export interface SheetItem {
  label: string;
  icon?: import("../../components/common/Icon").IconName;
  danger?: boolean;
  run: () => void;
}

interface MobileNav {
  tab: Tab;
  stack: Screen[];
  sheet: { title?: string; items: SheetItem[] } | null;
  setTab: (t: Tab) => void;
  push: (s: Screen) => void;
  pop: () => void;
  openSheet: (title: string | undefined, items: SheetItem[]) => void;
  closeSheet: () => void;
}

export const useMobile = create<MobileNav>((set, get) => ({
  tab: "home",
  stack: [],
  sheet: null,
  setTab: (tab) => set({ tab, stack: [], sheet: null }),
  push: (s) => {
    const top = get().stack.at(-1);
    if (top && top.kind === s.kind && top.id === s.id) return;
    set({ stack: [...get().stack, s], sheet: null });
  },
  pop: () => set({ stack: get().stack.slice(0, -1) }),
  openSheet: (title, items) => set({ sheet: { title, items } }),
  closeSheet: () => set({ sheet: null }),
}));

/** Bouton Retour d'Android : ferme la feuille, remonte d'un écran, revient à l'accueil. Faux = quitter. */
export function handleBack(): boolean {
  const s = useMobile.getState();
  if (s.sheet) {
    s.closeSheet();
    return true;
  }
  if (s.stack.length) {
    s.pop();
    return true;
  }
  if (s.tab !== "home") {
    s.setTab("home");
    return true;
  }
  return false;
}
