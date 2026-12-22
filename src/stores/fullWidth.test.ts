// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isFullWidth, useFullWidth } from "./fullWidth";

describe("pleine largeur", () => {
  it("par défaut pour les bases, au choix pour chaque page, et retenue", () => {
    const full = (id: string, kind: "document" | "database") => isFullWidth(useFullWidth.getState().choices, { id, kind });
    expect(full("p", "document")).toBe(false);
    expect(full("b", "database")).toBe(true);
    useFullWidth.getState().set("p", true);
    useFullWidth.getState().set("b", false);
    expect(full("p", "document")).toBe(true);
    expect(full("b", "database")).toBe(false);
    expect(JSON.parse(localStorage.getItem("carnet.fullWidth")!)).toEqual({ p: true, b: false });
  });
});
