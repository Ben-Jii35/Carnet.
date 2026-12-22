import { create } from "zustand";
import { api } from "../api";
import type { Category, ItemType, PageProperty } from "../api/types";
import { classics } from "../components/categories/look";
import { useApp } from "./app";

type Assign = Record<string, string[]>;

interface CategoriesStore {
  categories: Category[];
  properties: PageProperty[];
  byType: Record<ItemType, Assign>;
  load: () => Promise<void>;
  loadProperties: () => Promise<void>;
  setItem: (t: ItemType, itemId: string, ids: string[]) => Promise<void>;
  create: (name: string, color?: string | null, icon?: string | null) => Promise<Category | undefined>;
  /** Crée les classiques absents (statut, priorité…). Sans `force`, une seule fois par coffre. */
  addClassics: (force?: boolean) => Promise<number>;
}

export const useCategories = create<CategoriesStore>((set, get) => ({
  categories: [],
  properties: [],
  byType: { page: {}, task: {}, event: {} },
  load: async () => {
    try {
      const [categories, page, task, event] = await Promise.all([
        api.categoriesList(),
        api.categoriesAssignments("page"),
        api.categoriesAssignments("task"),
        api.categoriesAssignments("event"),
      ]);
      set({ categories, byType: { page, task, event } });
    } catch (e) {
      useApp.getState().fail(e);
    }
  },
  loadProperties: async () => {
    try {
      set({ properties: await api.pagePropertiesList() });
    } catch (e) {
      useApp.getState().fail(e);
    }
  },
  setItem: async (t, itemId, ids) => {
    const byType = get().byType;
    set({ byType: { ...byType, [t]: { ...byType[t], [itemId]: ids } } });
    try {
      await api.itemCategoriesSet(t, itemId, ids);
    } catch (e) {
      useApp.getState().fail(e);
    }
    await get().load();
  },
  create: async (name, color = null, icon = null) => {
    try {
      const c = await api.categoryCreate(name, color, icon);
      await get().load();
      return c;
    } catch (e) {
      useApp.getState().fail(e);
    }
  },
  addClassics: async (force = false) => {
    let added = 0;
    try {
      added = await api.classicsAdd(classics(), force);
    } catch (e) {
      useApp.getState().fail(e);
    }
    await Promise.all([get().load(), get().loadProperties()]);
    return added;
  },
}));
