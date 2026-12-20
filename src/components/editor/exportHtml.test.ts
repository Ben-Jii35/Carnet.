// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildHtml, inlineImages } from "./exportHtml";

describe("export HTML", () => {
  it("échappe le titre et garde le contenu", () => {
    const html = buildHtml("A <b> & \"c\"", "<p>Bonjour</p>", new Date(2026, 11, 20));
    expect(html).toContain("<title>A &lt;b&gt; &amp; &quot;c&quot;</title>");
    expect(html).toContain("<p>Bonjour</p>");
    expect(html).toContain("20 décembre 2026");
  });

  it("fige les cases et laisse les images web", async () => {
    const out = await inlineImages('<ul><li><input type="checkbox" checked></li></ul><img src="https://x.org/a.png">');
    expect(out).toContain("return false");
    expect(out).toContain('src="https://x.org/a.png"');
  });
});
