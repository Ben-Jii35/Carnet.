import { describe, expect, it } from "vitest";
import { bestUnit } from "./backupInterval";

describe("fréquence des sauvegardes", () => {
  it("choisit l'unité la plus lisible", () => {
    expect(bestUnit(0)).toBe("minutes");
    expect(bestUnit(90)).toBe("minutes");
    expect(bestUnit(60)).toBe("heures");
    expect(bestUnit(3 * 1440)).toBe("jours");
    expect(bestUnit(2 * 7 * 1440)).toBe("semaines");
    expect(bestUnit(30 * 1440)).toBe("mois");
  });
});
