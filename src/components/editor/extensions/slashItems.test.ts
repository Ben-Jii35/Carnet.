import { describe, expect, it } from "vitest";
import { filterSlashItems, slashItems } from "./slashItems";

const noop = () => {};

describe("filterSlashItems", () => {
  const items = slashItems({ pickImage: noop, pickFile: noop, editMath: noop });
  it("renvoie tout sans requête", () => expect(filterSlashItems(items, "")).toHaveLength(items.length));
  it("ignore les accents et la casse", () => {
    expect(filterSlashItems(items, "SÉPAR").map((i) => i.title)).toEqual(["Séparateur"]);
    expect(filterSlashItems(items, "tache").map((i) => i.title)).toEqual(["Cases à cocher"]);
  });
  it("cherche aussi dans les mots-clés", () => {
    expect(filterSlashItems(items, "h2").map((i) => i.title)).toEqual(["Titre 2"]);
    expect(filterSlashItems(items, "youtube").map((i) => i.title)).toEqual(["Intégration"]);
  });
  it("propose la sous-page seulement quand l'éditeur sait la créer", () => {
    expect(items.some((i) => i.title === "Sous-page")).toBe(false);
    const withSub = slashItems({ pickImage: noop, pickFile: noop, editMath: noop, newSubpage: noop });
    expect(filterSlashItems(withSub, "sous").map((i) => i.title)).toEqual(["Sous-page"]);
    expect(filterSlashItems(withSub, "aujourd").map((i) => i.title)).toEqual(["Date du jour"]);
  });
});
