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

describe("variables des modèles", () => {
  it("remplace {{date}}, {{heure}}, {{semaine}}", async () => {
    const { fillText, fillDoc, templateVars, isoWeek } = await import("./templates");
    const v = templateVars(new Date(2026, 11, 20, 9, 5));
    expect(fillText("Revue {{date}} à {{ heure }}", v)).toBe("Revue dimanche 20 décembre 2026 à 09:05");
    expect(fillText("S{{semaine}} {{inconnue}}", v)).toBe("S51 {{inconnue}}");
    expect(isoWeek(new Date(2027, 0, 1))).toBe(53);
    const d = fillDoc({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "{{jour}}" }] }] }, v);
    expect(d.content[0].content[0].text).toBe("dimanche");
  });
});
