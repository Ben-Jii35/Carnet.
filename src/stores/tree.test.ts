import { describe, expect, it } from "vitest";
import type { PageMeta } from "../api/types";
import { ancestors, buildTree, isSelfOrDescendant } from "./tree";

const page = (id: string, parentId: string | null, position: number, trashed = false): PageMeta => ({
  id, parentId, position, kind: "document", title: id, icon: null, isFavorite: false, isLocked: false, isTemplate: false, coverFile: null,
  createdAt: 0, updatedAt: 0, trashedAt: trashed ? 1 : null,
});

describe("buildTree", () => {
  it("trie et imbrique les pages vivantes", () => {
    const t = buildTree([page("b", null, 2), page("a", null, 1), page("c", "a", 1), page("x", "a", 0, true)]);
    expect(t.map((n) => n.page.id)).toEqual(["a", "b"]);
    expect(t[0].children.map((n) => n.page.id)).toEqual(["c"]);
  });
  it("remonte à la racine une page dont le parent est à la corbeille", () => {
    const t = buildTree([page("a", null, 1, true), page("c", "a", 1)]);
    expect(t.map((n) => n.page.id)).toEqual(["c"]);
  });
});

describe("ancestors", () => {
  it("renvoie la chaîne de la racine au parent", () => {
    const ps = [page("a", null, 1), page("b", "a", 1), page("c", "b", 1)];
    expect(ancestors(ps, "c").map((p) => p.id)).toEqual(["a", "b"]);
    expect(isSelfOrDescendant(ps, "a", "c")).toBe(true);
    expect(isSelfOrDescendant(ps, "c", "a")).toBe(false);
  });
});
