import { describe, expect, it } from "vitest";
import { annotationsMarkdown, parseAnnotations, selectionRects } from "./annotations";
import { cleanOcr } from "./ocr";

describe("annotations PDF", () => {
  const box = { left: 100, top: 50, width: 200, height: 400 };
  it("ramène la sélection en fractions et fusionne les mots d'une ligne", () => {
    const rects = selectionRects(
      [
        { left: 120, top: 90, width: 40, height: 10 },
        { left: 162, top: 90, width: 30, height: 10 },
        { left: 110, top: 102, width: 50, height: 10 },
      ],
      box,
    );
    expect(rects).toEqual([
      [0.1, 0.1, 0.36, 0.025],
      [0.05, 0.13, 0.25, 0.025],
    ]);
  });
  it("lit les annotations de façon défensive", () => {
    const list = parseAnnotations([{ page: 2, rects: [[0, 0, 1, 1]], color: "violet", text: "x" }, { page: 1 }, null]);
    expect(list).toHaveLength(1);
    expect(list[0].color).toBe("yellow");
    expect(list[0].note).toBe("");
  });
  it("exporte en Markdown par ordre de page", () => {
    const md = annotationsMarkdown("Doc.pdf", [
      { id: "b", page: 3, rects: [[0, 0.5, 1, 0.1]], color: "blue", text: "Fin", note: "", createdAt: 0 },
      { id: "a", page: 1, rects: [[0, 0.2, 1, 0.1]], color: "yellow", text: "Début  du\ntexte", note: "À revoir", createdAt: 0 },
    ]);
    expect(md).toBe("**Annotations — Doc.pdf**\n\n> Début du texte — p. 1\n\nÀ revoir\n\n> Fin — p. 3");
  });
});

describe("OCR", () => {
  it("nettoie la sortie", () => {
    expect(cleanOcr("Bon-\njour  à   tous\n\n\n\nFin \r\n")).toBe("Bonjour à tous\n\nFin");
  });
});
