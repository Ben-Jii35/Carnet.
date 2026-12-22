// Pages cochées dans la barre latérale (Ctrl clic, Maj clic), pour les déplacer ou les jeter ensemble.
import { create } from "zustand";
import { toggleRow } from "../components/database/selection";
import { useApp } from "./app";
import { topmost } from "./tree";

interface PageSelection {
  ids: ReadonlySet<string>;
  anchor: string | null;
  /** `order` : pages affichées, dans l'ordre ; sert à la plage de Maj clic. */
  toggle: (id: string, order: string[], range: boolean) => void;
  clear: () => void;
}

export const usePageSelection = create<PageSelection>((set, get) => ({
  ids: new Set(),
  anchor: null,
  toggle: (id, order, range) => {
    const { ids, anchor } = get();
    const view = useApp.getState().view;
    // Première Maj clic : la plage part de la page ouverte.
    const from = anchor ?? (view.kind === "page" ? view.id : null);
    set({ ids: toggleRow(ids, order, id, from, range), anchor: id });
  },
  clear: () => get().ids.size && set({ ids: new Set(), anchor: null }),
}));

/** Pages sélectionnées encore présentes, sans celles dont un parent l'est déjà. */
export const selectedPages = () => topmost(useApp.getState().pages, [...usePageSelection.getState().ids]);
