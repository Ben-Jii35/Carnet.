import { describe, expect, it } from "vitest";
import { matchScore } from "./match";

describe("correspondance de la palette", () => {
  it("classe début > mots > sous-chaîne > sous-séquence", () => {
    expect(matchScore("Nouvelle page", "nouv")).toBeGreaterThan(matchScore("Nouvelle page", "page"));
    expect(matchScore("Nouvelle page", "nou pa")).toBe(80);
    expect(matchScore("Paramètres : Apparence", "metre")).toBe(60);
    expect(matchScore("Nouvelle page", "nvpg")).toBe(30);
    expect(matchScore("Nouvelle page", "xyz")).toBe(0);
  });
  it("ignore accents et casse", () => {
    expect(matchScore("Thème sombre", "THEME")).toBeGreaterThan(90);
  });
});
