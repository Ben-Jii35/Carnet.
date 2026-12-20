import { describe, expect, it } from "vitest";
import { linkWikiRefs, rewriteFileLinks, stripFrontmatter, stripNotionProps } from "./importLinks";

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

describe("import Notion", () => {
  it("relie les liens Markdown vers un fichier importé", () => {
    const paths: Record<string, string> = { "Projet abc/Tâche def.md": "t1", "Accueil.md": "a1" };
    const r = (p: string) => paths[p] ?? null;
    const md = "Voir [Tâche](Tâche%20def.md#Étapes), [web](https://x.fr/a.md), ![img](i.png) et [retour](../Accueil.md).";
    expect(rewriteFileLinks(md, "Projet abc/Page.md", r)).toBe(
      "Voir [[§t1#Étapes]], [web](https://x.fr/a.md), ![img](i.png) et [[§a1]].",
    );
  });
  it("retire les propriétés de ligne en tête", () => {
    expect(stripNotionProps("Statut: Fait\nDate: 1 janv. 2026\n\nCorps: du texte", ["Nom", "Statut", "Date"])).toBe("Corps: du texte");
    expect(stripNotionProps("Note: libre", ["Statut"])).toBe("Note: libre");
  });
});
