import { describe, expect, it } from "vitest";
import type { PageMeta } from "../../api/types";
import { topmost } from "../../stores/tree";
import { matchesFilters, periodStart } from "./filters";

const page = (id: string, parentId: string | null, position: number, extra: Partial<PageMeta> = {}) =>
  ({ id, title: id, parentId, position, kind: "document", trashedAt: null, isTemplate: false, updatedAt: 100, ...extra }) as PageMeta;

describe("filtres de recherche", () => {
  it("se combinent", () => {
    const p = page("a", null, 1);
    expect(matchesFilters(p, {}, {})).toBe(true);
    expect(matchesFilters(p, { kind: "database" }, {})).toBe(false);
    expect(matchesFilters(p, { kind: "document", category: "c" }, { a: ["c"] })).toBe(true);
    expect(matchesFilters(p, { category: "c" }, {})).toBe(false);
    expect(matchesFilters(p, { since: 101 }, {})).toBe(false);
  });
  it("périodes depuis minuit", () => {
    const now = new Date(2026, 11, 22, 15, 30);
    expect(periodStart("today", now)).toBe(new Date(2026, 11, 22).getTime());
    expect(periodStart("week", now)).toBe(new Date(2026, 11, 16).getTime());
    expect(periodStart("year", now)).toBe(new Date(2026, 0, 1).getTime());
  });
});

describe("pages sélectionnées", () => {
  const pages = [page("a", null, 2), page("b", null, 1), page("a1", "a", 1), page("a2", "a1", 1), page("vieux", null, 3, { trashedAt: 1 })];
  it("suivent l'ordre de l'arbre, sans les sous-pages d'une page choisie", () => {
    expect(topmost(pages, ["a2", "a", "b", "vieux"])).toEqual(["b", "a"]);
    expect(topmost(pages, ["a2"])).toEqual(["a2"]);
  });
});
