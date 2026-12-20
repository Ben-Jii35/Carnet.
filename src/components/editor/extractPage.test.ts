// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { dropTitleBlock, extractTitle, splitClipboard } from "./extractPage";

describe("extractTitle", () => {
  it("prend la première ligne non vide", () => {
    expect(extractTitle("\n  Idées de cadeaux  \nlivre")).toBe("Idées de cadeaux");
  });
  it("coupe à un espace et ajoute …", () => {
    const t = extractTitle("Compte rendu de la réunion avec toute l'équipe produit sur la feuille de route 2027");
    expect(t.endsWith("…")).toBe(true);
    expect(t.length).toBeLessThanOrEqual(61);
    expect(t).not.toMatch(/\s…$/);
  });
});

describe("dropTitleBlock", () => {
  const h = { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Plan" }] };
  const p = { type: "paragraph", content: [{ type: "text", text: "a" }] };
  it("retire le titre en doublon", () => {
    expect(dropTitleBlock([h, p], "Plan")).toEqual([p]);
  });
  it("garde un titre seul ou différent", () => {
    expect(dropTitleBlock([h], "Plan")).toEqual([h]);
    expect(dropTitleBlock([h, p], "Autre")).toEqual([h, p]);
  });
});

describe("extractTitle ponctuation", () => {
  it("retire le point final", () => {
    expect(extractTitle("Budget serré, fin janvier.")).toBe("Budget serré, fin janvier");
  });
});

describe("splitClipboard", () => {
  it("un titre en tête devient le titre de la page", () => {
    expect(splitClipboard("\n# Plan de voyage\n\n- train")).toEqual({ title: "Plan de voyage", body: "\n- train" });
  });
  it("sinon la première ligne, sans puce, et tout le texte reste", () => {
    expect(splitClipboard("- Acheter du pain\n- Lait")).toEqual({ title: "Acheter du pain", body: "- Acheter du pain\n- Lait" });
  });
});
