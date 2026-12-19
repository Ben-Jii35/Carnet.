import { describe, expect, it } from "vitest";
import type { PageMeta } from "../api/types";
import { exportPaths } from "./exportPaths";

const pg = (id: string, title: string, parentId: string | null = null, position = 0, kind: PageMeta["kind"] = "document"): PageMeta => ({
  id, parentId, kind, title, icon: null, position, isFavorite: false, isLocked: false, isTemplate: false, coverFile: null, createdAt: 0, updatedAt: 0, trashedAt: null,
});

describe("chemins d'export", () => {
  it("garde l'arborescence, nettoie les noms et départage les homonymes", () => {
    const m = exportPaths([
      pg("f", "Projets", null, 0, "folder"),
      pg("a", "Site / web", "f", 0),
      pg("b", "Site / web", "f", 1),
      pg("c", "Détail", "a", 0),
      pg("d", "", null, 1),
      { ...pg("e", "Supprimée"), trashedAt: 1 },
    ]);
    expect(m.get("a")).toBe("Projets/Site _ web");
    expect(m.get("b")).toBe("Projets/Site _ web (2)");
    expect(m.get("c")).toBe("Projets/Site _ web/Détail");
    expect(m.get("d")).toBe("Sans titre");
    expect(m.has("e")).toBe(false);
  });
});
