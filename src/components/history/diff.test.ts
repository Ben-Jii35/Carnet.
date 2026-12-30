import { describe, expect, it } from "vitest";
import { diffLines, isChanged, linesOf } from "./diff";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const show = (a: string[], b: string[]) => diffLines(a, b).map((l) => l.pieces.map((x) => (x.change === "add" ? `+[${x.text}]` : x.change === "del" ? `-[${x.text}]` : x.text)).join(""));

describe("ce qui a changé", () => {
  it("ligne retouchée : seuls les mots changés ressortent", () => {
    expect(show(["Le loyer est de 700 euros"], ["Le loyer est de 750 euros par mois"])).toEqual(["Le loyer est de -[700]+[750] euros+[ par mois]"]);
  });
  it("lignes ajoutées, retirées et gardées", () => {
    expect(show(["un", "deux", "trois"], ["un", "trois", "quatre"])).toEqual(["un", "-[deux]", "trois", "+[quatre]"]);
    expect(diffLines(["a"], ["a"]).some(isChanged)).toBe(false);
    expect(show([], ["neuf"])).toEqual(["+[neuf]"]);
  });
  it("une ligne insérée avant une ligne retouchée ne brouille rien", () => {
    expect(show(["Acheter du pain complet"], ["Appeler Léa", "Acheter du pain de seigle"])).toEqual(["+[Appeler Léa]", "Acheter du pain -[complet]+[de seigle]"]);
  });
  it("un très long texte reste rapide", () => {
    const a = Array.from({ length: 3000 }, (_, i) => `ligne ${i}`);
    const start = performance.now();
    expect(diffLines(a, [...a.slice(0, 1500), "nouvelle", ...a.slice(1501)]).filter(isChanged)).toHaveLength(2);
    expect(performance.now() - start).toBeLessThan(1500);
  });
  it("lit une page : titres, cases, tableaux, blocs", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Courses" }] },
        { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p("Pain")] }, { type: "taskItem", attrs: { checked: false }, content: [p("Lait")] }] },
        { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [p("A")] }, { type: "tableCell", content: [p("B")] }] }] },
        { type: "fileBlock", attrs: { name: "bail.pdf" } },
      ],
    };
    expect(linesOf("document", doc)).toEqual(["## Courses", "☑ Pain", "☐ Lait", "A | B", "Fichier : bail.pdf"]);
    expect(linesOf("drawing", {})).toBeNull();
  });
  it("lit une base : ses colonnes, puis une ligne par fiche", () => {
    const state = { views: [], properties: [{ id: "p", databaseId: "d", name: "Prix", type: "number", options: {}, position: 1 }], rows: [{ id: "b", title: "Poires", position: 2, values: {} }, { id: "a", title: "Pommes", position: 1, values: { p: 2.5 } }] };
    expect(linesOf("database", state)).toEqual(["Colonnes : Prix", "Pommes · Prix : 2,5", "Poires"]);
  });
});
