// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { Database, PageMeta } from "../../api/types";
import { docToHtml, docToMarkdown, htmlToDoc } from "../editor/markdown";
import { allDatabasesChanged, databaseChanged, databaseTable, onDatabaseChange } from "./embedded";

const page = (id: string, title: string, trashedAt: number | null = null) => ({ id, title, trashedAt }) as PageMeta;
const db = {
  page: page("d", "Dépenses"),
  properties: [
    { id: "prix", databaseId: "d", name: "Prix", type: "number", options: {}, position: 0 },
    { id: "secret", databaseId: "d", name: "Interne", type: "text", options: {}, position: 1 },
  ],
  views: [
    { id: "v1", databaseId: "d", name: "Tout", type: "table", config: {}, position: 0 },
    { id: "v2", databaseId: "d", name: "Trié", type: "table", config: { hidden: ["secret"], sorts: [{ propertyId: "prix", direction: "desc" }] }, position: 1 },
  ],
  rows: [
    { page: page("a", "Pain"), values: { prix: 1.5, secret: "x" } },
    { page: page("b", "Livre"), values: { prix: 20, secret: "y" } },
    { page: page("c", "Jeté", 1), values: { prix: 99 } },
  ],
} as unknown as Database;

describe("base affichée dans une page", () => {
  it("s'exporte comme la vue choisie : tri, colonnes cachées, sans la corbeille", () => {
    const md = docToMarkdown({ type: "doc", content: databaseTable(db, "v2", new Map()) });
    expect(md).toContain("**Dépenses**");
    expect(md).not.toMatch(/Interne|Jeté/);
    expect(md.indexOf("Livre")).toBeLessThan(md.indexOf("Pain"));
    expect(md).toContain("1,5");
  });

  it("garde la base et la vue en copier-coller, et devient un lien en Markdown", () => {
    const doc = { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: "d", viewId: "v2", label: "Dépenses" } }] };
    expect(htmlToDoc(docToHtml(doc)).content?.[0]).toEqual(doc.content[0]);
    expect(docToMarkdown(doc).trim()).toBe("[[Dépenses]]");
  });

  it("prévient les autres vues de la même base, pas celle qui a changé", () => {
    const [a, b, other] = [vi.fn(), vi.fn(), vi.fn()];
    const off = [onDatabaseChange("d", a), onDatabaseChange("d", b), onDatabaseChange("e", other)];
    databaseChanged("d", a);
    expect([a, b, other].map((f) => f.mock.calls.length)).toEqual([0, 1, 0]);
    allDatabasesChanged();
    expect([a, b, other].map((f) => f.mock.calls.length)).toEqual([1, 2, 1]);
    off.forEach((f) => f());
    databaseChanged("d", a);
    expect(b).toHaveBeenCalledTimes(2);
  });
});
