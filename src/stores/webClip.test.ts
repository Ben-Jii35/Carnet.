// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const saved: { title: string; doc: unknown }[] = [];
vi.mock("../api", () => ({
  api: {
    pageCreate: async (_p: string | null, title: string, kind = "document") => ({ id: `${kind}-${title}`, title }),
    pageSaveContent: async (id: string, doc: unknown) => void saved.push({ title: id, doc }),
    fileImportUrl: async (url: string) => {
      if (url.includes("casse")) throw new Error("404");
      return { id: "f".repeat(64) };
    },
  },
  fileUrl: (id: string) => `carnet://localhost/${id}`,
}));
vi.mock("./app", () => ({ useApp: { getState: () => ({ pages: [] }) } }));

const { cleanArticleHtml, extractArticle, savePage, sourceBlock } = await import("./webClip");

describe("web clipper", () => {
  it("nettoie le HTML et rend les adresses absolues", () => {
    const html = cleanArticleHtml(
      `<p>Lire <a href="/suite">la suite</a> <a href="javascript:alert(1)">x</a></p><script>bad()</script><img data-src="img/a.jpg" src="data:,"><img srcset="s.jpg 300w, l.jpg 1200w"><form><input></form>`,
      "https://exemple.fr/blog/article",
    );
    expect(html).toContain('href="https://exemple.fr/suite"');
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("script");
    expect(html).not.toContain("<form");
    expect(html).toContain('src="https://exemple.fr/blog/img/a.jpg"');
    expect(html).toContain('src="https://exemple.fr/blog/l.jpg"');
  });

  it("extrait l'article principal", async () => {
    const para = "Un long paragraphe sur la photosynthèse et les plantes vertes, ".repeat(12);
    const page = `<html><head><title>Les plantes — Mon blog</title></head><body><nav><a href="/">Accueil</a> <a href="/contact">Contact</a></nav>
      <article><h1>Les plantes</h1><p>${para}</p><p>${para}</p><p>${para}</p></article><footer>© 2026 Pub pub pub</footer></body></html>`;
    const a = await extractArticle(page, "https://exemple.fr/plantes");
    expect(a.title).toContain("plantes");
    expect(a.html).toContain("photosynthèse");
    expect(a.html).not.toContain("Contact");
  });

  it("en-tête de source", () => {
    const b = sourceBlock({ url: "https://www.exemple.fr/a", title: "A", html: "", byline: "Léa" }, new Date(2026, 11, 20));
    expect(JSON.stringify(b)).toContain('"text":"exemple.fr"');
    expect(JSON.stringify(b)).toContain("Léa · enregistré le 20 décembre 2026");
  });

  it("crée la page dans « Pages web », images rangées dans le coffre", async () => {
    const page = await savePage({ url: "https://exemple.fr/a", title: "  Titre  ", html: `<h2>Partie</h2><p>Texte</p><img src="https://exemple.fr/ok.png"><img src="https://exemple.fr/casse.png">` });
    expect(page.title).toBe("Titre");
    const doc = JSON.stringify(saved.at(-1)!.doc);
    expect(doc).toContain('"fileId":"' + "f".repeat(64));
    expect(doc).toContain("https://exemple.fr/casse.png");
    expect(doc).toContain('"type":"heading"');
  });
});

describe("extension de navigateur", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  const manifest = JSON.parse(read("clipper/manifest.json")) as { host_permissions: string[]; icons: Record<string, string> };

  it("demande un accès que Firefox comprend : une adresse sans port", () => {
    expect(manifest.host_permissions).toEqual(["http://127.0.0.1/*"]);
    // Le même port des deux côtés.
    const port = /PORT: u16 = (\d+)/.exec(read("src-tauri/src/clipper.rs"))![1];
    expect(read("clipper/clip.js")).toContain(`http://127.0.0.1:${port}"`);
  });

  it("n'a pas deux fois le même nom dans ses scripts, chargés ensemble dans la fenêtre", () => {
    const names = ["clip.js", "popup.js"].map((f) => [...read(`clipper/${f}`).matchAll(/^(?:const|let|async function|function) (\w+)/gm)].map((m) => m[1]));
    expect(names[0].filter((n) => names[1].includes(n))).toEqual([]);
  });
});
