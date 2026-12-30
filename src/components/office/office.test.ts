// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Database } from "../../api/types";
import { buildDocx, hex, imageSize } from "./docx";
import { esc, type OfficePart } from "./parts";
import { buildXlsx, columnName, databaseXlsx, sheetName } from "./xlsx";

const part = (parts: OfficePart[], path: string) => parts.find((p) => p.path === path)?.text ?? "";
/** Chaque partie doit être du XML bien formé, sinon Office refuse tout le fichier. */
const wellFormed = (parts: OfficePart[]) =>
  parts.filter((p) => p.text !== undefined).forEach((p) => expect(new DOMParser().parseFromString(p.text!, "application/xml").querySelector("parsererror")?.textContent ?? "", p.path).toBe(""));

describe("fichier Excel", () => {
  it("nomme colonnes et feuilles comme Excel", () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
    expect(sheetName("Budget : 2026/2027 [v2]")).toBe("Budget   2026 2027  v2");
    expect(sheetName("x".repeat(40))).toHaveLength(31);
    expect(sheetName(" / ")).toBe("Feuille 1");
  });

  it("garde les types, et n'écrit jamais de formule", () => {
    const parts = buildXlsx("L'été", ["Nom", "Prix"], [["=1+1 <b>", 12.5], [true, { date: "2026-12-30" }], [null, Number.NaN], ["\u0001ok", ""]]);
    wellFormed(parts);
    const xml = part(parts, "xl/worksheets/sheet1.xml");
    expect(xml).toContain(`<c r="A2" t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;b&gt;</t></is></c><c r="B2"><v>12.5</v></c>`);
    expect(xml).toContain(`<c r="A3" t="b"><v>1</v></c><c r="B3" s="1"><v>46386</v></c>`);
    expect(xml).toContain(`<row r="4"></row>`);
    expect(xml).not.toContain("<f>");
    expect(xml).not.toContain("\u0001");
    expect(part(parts, "xl/workbook.xml")).toContain("'L''été'!$A$1:$B$5");
  });

  it("exporte une base avec ses vraies valeurs", () => {
    const db = {
      page: { id: "d", title: "Courses" },
      properties: [
        { id: "n", name: "Prix", type: "number", options: { format: "euro" } },
        { id: "d", name: "Le", type: "date", options: {} },
        { id: "s", name: "Rayon", type: "select", options: { choices: [{ id: "c1", name: "Fruits" }] } },
      ],
      views: [],
      rows: [{ page: { id: "r", title: "Pommes" }, values: { n: 3.2, d: "2026-12-30", s: "c1" } }],
    } as unknown as Database;
    const xml = part(databaseXlsx(db, db.rows, db.properties), "xl/worksheets/sheet1.xml");
    expect(xml).toContain(`<c r="B2"><v>3.2</v></c><c r="C2" s="1"><v>46386</v></c><c r="D2" t="inlineStr"><is><t xml:space="preserve">Fruits</t></is></c>`);
  });
});

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const doc = (html: string) => {
  const parts = buildDocx("Titre & co", html);
  wellFormed(parts);
  return { parts, xml: part(parts, "word/document.xml") };
};
/** Textes des paragraphes, avec leur style. */
const paragraphs = (xml: string) =>
  [...new DOMParser().parseFromString(xml, "application/xml").getElementsByTagName("w:p")].map((p) => [p.getElementsByTagName("w:pStyle")[0]?.getAttribute("w:val") ?? "", [...p.getElementsByTagName("w:t")].map((x) => x.textContent).join("")]);

describe("document Word", () => {
  it("titres, mise en forme, liens et couleurs", () => {
    const { xml, parts } = doc(`<h2>Partie</h2><p style="text-align: center">Un <strong>mot</strong> <em>penché</em>, <span style="color: rgb(200, 10, 0)">rouge</span> et <a href="https://exemple.org/?a=1&b=2">lien</a></p><hr>`);
    expect(paragraphs(xml).slice(0, 3)).toEqual([["Title", "Titre & co"], ["Heading2", "Partie"], ["", "Un mot penché, rouge et lien"]]);
    expect(xml).toContain(`<w:rPr><w:b/></w:rPr><w:t xml:space="preserve">mot</w:t>`);
    expect(xml).toContain(`<w:color w:val="C80A00"/>`);
    expect(xml).toContain(`<w:jc w:val="center"/>`);
    expect(part(parts, "word/_rels/document.xml.rels")).toContain(`Target="https://exemple.org/?a=1&amp;b=2" TargetMode="External"`);
  });

  it("n'écrit pas de lien vers autre chose que le Web", () => {
    const { parts } = doc(`<p><a href="javascript:alert(1)">clic</a><a href="file:///c:/x">x</a></p>`);
    expect(part(parts, "word/_rels/document.xml.rels")).not.toContain("hyperlink");
  });

  it("listes imbriquées, numérotées et à cocher", () => {
    const { xml, parts } = doc(
      `<ul><li><p>a</p><ul><li><p>b</p></li></ul></li></ul><ol start="3"><li><p>c</p></li></ol><ol><li><p>d</p></li></ol><ul data-type="taskList"><li data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>fait</p></div></li><li data-checked="false"><label><input type="checkbox"></label><div><p>à faire</p></div></li></ul>`,
    );
    expect(paragraphs(xml).slice(1).map((p) => p[1])).toEqual(["a", "b", "c", "d", "☑ fait", "☐ à faire"]);
    expect([...xml.matchAll(/<w:ilvl w:val="(\d)"\/><w:numId w:val="(\d)"\/>/g)].map((m) => m[1] + m[2])).toEqual(["01", "11", "02", "03"]);
    expect(part(parts, "word/numbering.xml")).toContain(`<w:num w:numId="2"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"/>`);
  });

  it("tableaux, cellules fusionnées comprises", () => {
    const { xml } = doc(`<table><tbody><tr><th>A</th><th>B</th><th>C</th></tr><tr><td rowspan="2">1</td><td colspan="2">2</td></tr><tr><td>3</td><td></td></tr></tbody></table>`);
    const rows = [...new DOMParser().parseFromString(xml, "application/xml").getElementsByTagName("w:tr")];
    expect(rows.map((r) => r.getElementsByTagName("w:tc").length)).toEqual([3, 2, 3]);
    expect(xml).toContain(`<w:gridSpan w:val="2"/>`);
    expect(xml).toContain(`<w:vMerge w:val="restart"/>`);
    // Word répare (ou refuse) un tableau dont une cellule ne finit pas par un paragraphe.
    rows.flatMap((r) => [...r.getElementsByTagName("w:tc")]).forEach((c) => expect(c.lastElementChild?.tagName).toBe("w:p"));
  });

  it("images, encadrés, colonnes, code et blocs repliés", () => {
    const { xml, parts } = doc(
      `<img src="data:image/png;base64,${PNG}" alt="Vue"><div data-type="callout" data-variant="danger"><p>Gare</p></div><div data-type="columns"><div data-type="column"><p>g</p></div><div data-type="column"><p>d</p></div></div><pre><code>a = 1\n  b</code></pre><details><summary>Plus</summary><div data-type="detailsContent"><p>dedans</p></div></details><div data-type="file" name="devis.pdf"></div><nav data-type="toc"></nav>`,
    );
    expect(parts.find((p) => p.path === "word/media/image1.png")?.base64).toBe(PNG);
    expect(xml).toContain(`descr="Vue"`);
    expect(xml).toContain(`w:fill="FCE8E6"`);
    expect(paragraphs(xml).map((p) => p[1]).filter(Boolean)).toEqual(["Titre & co", "Gare", "g", "d", "a = 1  b", "Plus", "dedans", "📎 devis.pdf"]);
    expect(xml).toContain("<w:br/>");
  });

  it("lit couleurs et dimensions", () => {
    expect([hex("#abc"), hex("#A1b2C3ff"), hex("rgba(1, 2, 255, .5)"), hex("var(--x)"), hex(null)]).toEqual(["AABBCC", "A1B2C3", "0102FF", undefined, undefined]);
    expect(imageSize(Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0)))).toEqual({ width: 1, height: 1 });
    expect(imageSize(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0, 50, 0, 80, 3]))).toEqual({ width: 80, height: 50 });
    expect(imageSize(new Uint8Array(3))).toBeNull();
    expect(esc("a\u0000<\ud800b😀")).toBe("a&lt;b😀");
  });
});
