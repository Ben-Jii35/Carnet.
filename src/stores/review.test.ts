// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { PageMeta, Task } from "../api/types";
import { journalTitle } from "../components/home/format";
import { reviewTitle, weeklyReviewDoc } from "./review";

const now = new Date(2026, 11, 20, 9, 0);
const page = (id: string, title: string, extra: Partial<PageMeta> = {}): PageMeta =>
  ({ id, parentId: null, kind: "document", title, icon: null, position: 0, isFavorite: false, isLocked: false, isTemplate: false, trashedAt: null, createdAt: 0, updatedAt: 0, coverFile: null, ...extra }) as PageMeta;
const task = (title: string, extra: Partial<Task>): Task =>
  ({ id: title, uid: title, title, notes: "", done: false, priority: 0, due: null, pageId: null, position: 0, createdAt: 0, updatedAt: 0, completedAt: null, parentId: null, rrule: null, ...extra }) as Task;

describe("revue de la semaine", () => {
  it("réunit notes du jour, pages, tâches faites et en retard", () => {
    const pages = [
      page("j1", journalTitle(new Date(2026, 11, 18))),
      page("j0", journalTitle(new Date(2026, 11, 1))),
      page("p1", "Projet", { updatedAt: now.getTime() - 3600_000 }),
      page("p2", "Vieux", { updatedAt: now.getTime() - 30 * 86_400_000 }),
    ];
    const tasks = [
      task("Faite", { done: true, completedAt: now.getTime() - 86_400_000 }),
      task("Ancienne", { done: true, completedAt: now.getTime() - 20 * 86_400_000 }),
      task("Retard", { due: "2026-12-10" }),
    ];
    const json = JSON.stringify(weeklyReviewDoc(now, pages, tasks));
    expect(json).toContain('"pageId":"j1"');
    expect(json).not.toContain('"pageId":"j0"');
    expect(json).toContain('"pageId":"p1"');
    expect(json).not.toContain('"pageId":"p2"');
    expect(json).toContain("Faite");
    expect(json).not.toContain("Ancienne");
    expect(json).toContain("En retard (1)");
    expect(reviewTitle(now)).toBe("Revue de la semaine 51 (2026)");
  });
});
