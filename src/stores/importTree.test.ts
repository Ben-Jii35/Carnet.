// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// API en mémoire : pages, bases et contenus.
const pages: { id: string; parentId: string | null; title: string; kind: string }[] = [];
const contents = new Map<string, unknown>();
let n = 0;
const page = (parentId: string | null, title: string, kind = "document") => {
  const p = { id: `p${++n}`, parentId, title, kind };
  pages.push(p);
  return p;
};
vi.mock("../api", () => ({
  api: {
    pageCreate: async (parentId: string | null, title: string, kind?: string) => page(parentId, title, kind),
    dbCreate: async (parentId: string | null, title: string) => ({ page: page(parentId, title, "database"), properties: [] }),
    dbDeleteProperty: async () => {},
    dbAddProperty: async (_db: string, name: string) => ({ id: `prop-${name}` }),
    dbAddRow: async (db: string, title: string) => ({ page: page(db, title) }),
    pageSaveContent: async (id: string, data: unknown) => void contents.set(id, data),
  },
}));
vi.mock("./app", () => ({ useApp: { getState: () => ({ pages: [] }) } }));

const { importTree } = await import("./vaultExport");

beforeEach(() => {
  pages.length = 0;
  contents.clear();
  n = 0;
});

describe("importTree", () => {
  it("sous-pages Notion, base et lignes, liens entre fichiers", async () => {
    const count = await importTree(
      {
        files: [
          { folders: [], name: "Projet", title: "Projet", markdown: "Voir [T](Projet%20abc/Base%20def/T%C3%A2che%20ghi.md)", path: "Projet abc.md" },
          { folders: ["Projet", "Base"], name: "Tâche", title: "Tâche", markdown: "Statut: Fait\n\nCorps", path: "Projet abc/Base def/Tâche ghi.md" },
          { folders: ["Projet"], name: "Notes", title: "Notes", markdown: "Texte", path: "Projet abc/Notes jkl.md" },
        ],
        csvs: [{ folders: ["Projet"], title: "Base", text: "Nom,Statut\nTâche,Fait\nAutre,À faire" }],
      },
      "root",
    );
    expect(count).toBe(4);
    const byTitle = (t: string) => pages.find((p) => p.title === t)!;
    expect(byTitle("Projet").parentId).toBe("root");
    expect(byTitle("Notes").parentId).toBe(byTitle("Projet").id);
    expect(byTitle("Base").parentId).toBe(byTitle("Projet").id);
    expect(pages.filter((p) => p.title === "Tâche")).toHaveLength(1);
    expect(byTitle("Tâche").parentId).toBe(byTitle("Base").id);
    expect(pages.some((p) => p.kind === "folder")).toBe(false);
    const json = JSON.stringify(contents.get(byTitle("Projet").id));
    expect(json).toContain(`"pageId":"${byTitle("Tâche").id}"`);
    expect(JSON.stringify(contents.get(byTitle("Tâche").id))).not.toContain("Statut");
  });
});
