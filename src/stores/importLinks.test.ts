import { describe, expect, it } from "vitest";
import { linkWikiRefs, stripFrontmatter } from "./importLinks";

describe("import Obsidian", () => {
  it("retire l'en-tête YAML", () => {
    expect(stripFrontmatter("---\ntags: [a, b]\ndate: 2024-01-01\n---\n# Titre\n")).toBe("# Titre\n");
    expect(stripFrontmatter("# Pas d'en-tête\n---\n")).toBe("# Pas d'en-tête\n---\n");
  });
  it("relie les [[liens]] connus, garde les autres", () => {
    const pages: Record<string, string> = { dune: "p1", fondation: "p2" };
    const resolve = (t: string) => (pages[t.toLowerCase()] ? { id: pages[t.toLowerCase()], title: t } : null);
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Voir [[Dune]], [[Fondation|le cycle]] et [[Inconnue]]." }] }],
    };
    const out = linkWikiRefs(doc, resolve).content![0].content!;
    expect(out.map((n) => n.type)).toEqual(["text", "pageLink", "text", "pageLink", "text"]);
    expect(out[1].attrs).toEqual({ pageId: "p1", label: "Dune" });
    expect(out[4].text).toBe(" et [[Inconnue]].");
  });
  it("garde le titre visé par [[Page#Titre]]", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "[[Dune#Les Fremen]]" }] }] };
    const out = linkWikiRefs(doc, () => ({ id: "p1", title: "Dune" })).content![0].content!;
    expect(out[0].attrs).toEqual({ pageId: "p1", label: "Dune", anchor: "Les Fremen" });
  });
});
