import { create } from "zustand";
import { api } from "../api";
import type { Category, ItemType, PageProperty } from "../api/types";
import { useApp } from "./app";

type Assign = Record<string, string[]>;

interface CategoriesStore {
  categories: Category[];
  properties: PageProperty[];
  byType: Record<ItemType, Assign>;
  load: () => Promise<void>;
  loadProperties: () => Promise<void>;
  setItem: (t: ItemType, itemId: string, ids: string[]) => Promise<void>;
  create: (name: string) => Promise<Category | undefined>;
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
  create: async (name) => {
    try {
      const c = await api.categoryCreate(name);
      await get().load();
      return c;
    } catch (e) {
      useApp.getState().fail(e);
    }
  },
}));

export const CATEGORY_COLORS = ["#d9730d", "#2f7fc1", "#448361", "#9065b0", "#c14c8a", "#c94335", "#c29a0c", "#787774"];
