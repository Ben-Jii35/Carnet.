// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { docToMarkdown, looksLikeMarkdown, markdownToDoc } from "./markdown";

const ID = "a".repeat(64);

describe("conversion Markdown", () => {
  it("exporte les blocs de base, les images du coffre et les liens de page", () => {
    const md = docToMarkdown({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Titre" }] },
        { type: "paragraph", content: [{ type: "text", text: "Voir " }, { type: "pageLink", attrs: { pageId: "p1", label: "Autre" } }] },
        { type: "image", attrs: { fileId: ID, alt: "photo" } },
        { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph", content: [{ type: "text", text: "fait" }] }] }] },
      ],
    });
    expect(md).toContain("## Titre");
    expect(md).toContain("[[Autre]]");
    expect(md).toContain(`![photo](carnet-file:${ID})`);
    expect(md).toMatch(/- \[x\] fait/);
  });

  it("exporte le surlignage, ignore la couleur et la table des matières", () => {
    const md = docToMarkdown({
      type: "doc",
      content: [
        { type: "tableOfContents" },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "clé", marks: [{ type: "highlight", attrs: { color: "rgba(255, 212, 0, 0.35)" } }] },
            { type: "text", text: " rouge", marks: [{ type: "textStyle", attrs: { color: "#e5484d" } }] },
          ],
        },
      ],
    });
    expect(md).toContain("==clé==");
    expect(md).toContain("rouge");
    expect(md).not.toContain("#e5484d");
  });

  it("importe le Markdown et retrouve les images du coffre", () => {
    const doc = markdownToDoc(`# H1\n\nTexte **gras**\n\n![x](carnet-file:${ID})\n\n| a | b |\n|---|---|\n| 1 | 2 |\n`);
    const types = (doc.content ?? []).map((n) => n.type);
    expect(types).toContain("heading");
    expect(types).toContain("table");
    const img = JSON.stringify(doc);
    expect(img).toContain(`"fileId":"${ID}"`);
  });

  it("reconnaît du Markdown collé, pas du texte ordinaire", () => {
    expect(looksLikeMarkdown("# Titre\n\n- un\n- deux")).toBe(true);
    expect(looksLikeMarkdown("- [ ] lait\n- [x] pain")).toBe(true);
    expect(looksLikeMarkdown("Bonjour,\nà demain.")).toBe(false);
    expect(looksLikeMarkdown("un mot")).toBe(false);
    expect(looksLikeMarkdown("[[Refonte du site]]")).toBe(true);
    expect(looksLikeMarkdown("voir **ceci**")).toBe(true);
  });
});

describe("encadrés Obsidian / GitHub", () => {
  it("> [!WARNING] devient un encadré « attention »", () => {
    const d = markdownToDoc("> [!WARNING] Prudence\n> Attention ici");
    expect(d.content?.[0].type).toBe("callout");
    expect(d.content?.[0].attrs?.variant).toBe("attention");
    expect(JSON.stringify(d)).toContain("Prudence");
    expect(JSON.stringify(d)).toContain("Attention ici");
    expect(JSON.stringify(d)).not.toContain("[!WARNING]");
  });
  it("une citation ordinaire reste une citation", () => {
    expect(markdownToDoc("> Une citation").content?.[0].type).toBe("blockquote");
  });
  it("aller-retour d'un encadré", () => {
    const md = docToMarkdown({ type: "doc", content: [{ type: "callout", attrs: { variant: "conseil" }, content: [{ type: "paragraph", content: [{ type: "text", text: "Astuce" }] }] }] });
    expect(markdownToDoc(md).content?.[0]).toMatchObject({ type: "callout", attrs: { variant: "conseil" } });
  });
});
