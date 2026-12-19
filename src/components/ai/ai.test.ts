import { describe, expect, it } from "vitest";
import { outlineToMindmap, toMarkdownList } from "../mindmap/model";

describe("IA → carte mentale", () => {
  it("une seule racine devient l'idée centrale", () => {
    const d = outlineToMindmap("- Voyage\n  - Japon\n    - Tokyo\n  - Budget", "Page");
    expect(d.root.id).toBe("root");
    expect(d.root.text).toBe("Voyage");
    expect(toMarkdownList(d.root)).toBe("- Japon\n  - Tokyo\n- Budget");
  });
  it("plusieurs branches : le titre de la page devient la racine", () => {
    const d = outlineToMindmap("- A\n- B", "Ma page");
    expect(d.root.text).toBe("Ma page");
    expect(d.root.children.map((c) => c.text)).toEqual(["A", "B"]);
  });
});
