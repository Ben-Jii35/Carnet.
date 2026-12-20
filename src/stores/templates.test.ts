// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { docToMarkdown } from "../components/editor/markdown";
import { BUILTIN_TEMPLATES } from "./templates";

describe("modèles intégrés", () => {
  it("chaque modèle est un document valide pour l'éditeur", () => {
    expect(BUILTIN_TEMPLATES.length).toBeGreaterThanOrEqual(7);
    for (const t of BUILTIN_TEMPLATES) {
      const md = docToMarkdown(t.doc() as never);
      expect(md.length, t.key).toBeGreaterThan(10);
    }
  });
});
