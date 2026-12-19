import { describe, expect, it } from "vitest";
import { filterSlashItems, slashItems } from "./slashItems";

describe("filterSlashItems", () => {
  const items = slashItems(() => {});
  it("renvoie tout sans requête", () => expect(filterSlashItems(items, "")).toHaveLength(items.length));
  it("ignore les accents et la casse", () => {
    expect(filterSlashItems(items, "SÉPAR").map((i) => i.title)).toEqual(["Séparateur"]);
    expect(filterSlashItems(items, "tache").map((i) => i.title)).toEqual(["Cases à cocher"]);
  });
  it("cherche aussi dans les mots-clés", () => {
    expect(filterSlashItems(items, "h2").map((i) => i.title)).toEqual(["Titre 2"]);
  });
});
