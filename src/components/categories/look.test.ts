import { describe, expect, it } from "vitest";
import { autoColor, categoryIcon, classics, guessIcon, LOOK_COLORS, propertyColor, propertyIcon } from "./look";
import { ICON_GROUPS } from "../common/iconGroups";

describe("apparence des catégories et propriétés", () => {
  it("devine l'icône d'après le nom, sans accents ni casse", () => {
    expect(guessIcon("Études")).toBe("graduation");
    expect(guessIcon("  IDÉES ")).toBe("bulb");
    expect(guessIcon("Travail")).toBe("briefcase");
    expect(guessIcon("Xyz")).toBeNull();
  });

  it("l'icône choisie passe avant l'automatique, une icône inconnue est ignorée", () => {
    expect(categoryIcon({ name: "Travail", icon: "star" })).toBe("star");
    expect(categoryIcon({ name: "Travail", icon: "nexistepas" })).toBe("briefcase");
    expect(categoryIcon({ name: "Travail", icon: "toString" })).toBe("briefcase");
    expect(categoryIcon({ name: "Xyz", icon: null })).toBe("tag");
    expect(propertyIcon({ name: "Xyz", type: "number", options: {} })).toBe("hash");
  });

  it("la couleur automatique prend la moins utilisée", () => {
    expect(autoColor([])).toBe(LOOK_COLORS[0]);
    expect(autoColor([LOOK_COLORS[0], LOOK_COLORS[1]])).toBe(LOOK_COLORS[2]);
    expect(autoColor([...LOOK_COLORS, LOOK_COLORS[0]])).toBe(LOOK_COLORS[1]);
    expect(propertyColor({ id: "a", options: {} })).toBe(propertyColor({ id: "a", options: {} }));
  });

  it("les classiques sont valides", () => {
    const c = classics();
    expect(c.properties.map((p) => p.name)).toEqual(expect.arrayContaining(["Statut", "Priorité", "Échéance"]));
    for (const x of c.categories) expect(LOOK_COLORS.includes(x.color) && ICON_GROUPS.some((g) => g.items.some(([i]) => i === x.icon))).toBe(true);
    for (const p of c.properties) expect(p.type !== "select" || p.options.choices!.length > 1).toBe(true);
  });
});
