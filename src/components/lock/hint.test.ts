import { describe, expect, it } from "vitest";
import { hintRevealsPassword } from "./hint";

describe("hintRevealsPassword", () => {
  it("accepte un indice qui partage un mot avec le mot de passe", () => {
    expect(hintRevealsPassword("chat", "mon chat Félix 2019")).toBe(false);
    expect(hintRevealsPassword("a", "motdepasse")).toBe(false);
    expect(hintRevealsPassword("", "motdepasse")).toBe(false);
  });

  it("refuse un indice qui contient le mot de passe entier", () => {
    expect(hintRevealsPassword("motdepasse", "motdepasse")).toBe(true);
    expect(hintRevealsPassword("c'est MotDePasse !", "motdepasse")).toBe(true);
    expect(hintRevealsPassword("monchatfélix", "Mon chat Félix")).toBe(true);
  });
});
