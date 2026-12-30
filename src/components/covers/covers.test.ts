// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { coverFile, COVERS } from "./covers";

describe("couvertures fournies", () => {
  it("sont des images SVG valides, toutes différentes, sans rien à télécharger", async () => {
    expect(new Set(COVERS.map((c) => c.svg)).size).toBe(COVERS.length);
    expect(new Set(COVERS.map((c) => c.id)).size).toBe(COVERS.length);
    for (const c of COVERS) {
      const doc = new DOMParser().parseFromString(c.svg, "image/svg+xml");
      expect(doc.querySelector("parsererror"), c.id).toBeNull();
      expect(c.svg.replace("http://www.w3.org/2000/svg", ""), c.id).not.toMatch(/https?:|NaN|undefined/);
    }
    expect(coverFile(COVERS[0]).name).toBe("couverture-aube.svg");
  });
});
