import { describe, expect, it } from "vitest";
import { allows, findText, parseQuery, plainQuery } from "./query";

describe("recherche précise", () => {
  it("mots, expressions exactes et exclusions", () => {
    expect(parseQuery('bail "loyer mensuel" -brouillon')).toEqual({ words: ["bail"], phrases: ["loyer mensuel"], excluded: ["brouillon"] });
    expect(parseQuery("« loyer mensuel » -“à revoir”")).toEqual({ words: [], phrases: ["loyer mensuel"], excluded: ["à revoir"] });
  });
  it("trait d'union, guillemet pas encore fermé et exclusion seule", () => {
    expect(parseQuery("rendez-vous").words).toEqual(["rendez-vous"]);
    expect(parseQuery('"en cours')).toEqual({ words: ["en", "cours"], phrases: [], excluded: [] });
    expect(parseQuery("-12")).toEqual({ words: ["12"], phrases: [], excluded: [] });
    expect(parseQuery(" - « ")).toEqual({ words: [], phrases: [], excluded: [] });
  });
  it("filtre un titre sans tenir compte des accents", () => {
    const q = parseQuery('bail "loyer mensuel" -brouillon');
    expect(allows(q, "Bail : Loyer mensuel")).toBe(true);
    expect(allows(q, "Bail : loyer du mensuel")).toBe(false);
    expect(allows(q, "Bail loyer mensuel (brouillons)")).toBe(false);
    expect(allows(parseQuery("bail"), "n'importe quoi")).toBe(true);
  });
  it("texte à chercher dans la page ouverte", () => {
    expect(findText(parseQuery('bail "loyer mensuel"'))).toBe("loyer mensuel");
    expect(findText(parseQuery("bail loyer -vieux"))).toBe("bail loyer");
    expect(plainQuery(parseQuery('bail "loyer mensuel" -x'))).toBe("loyer mensuel bail");
  });
});
