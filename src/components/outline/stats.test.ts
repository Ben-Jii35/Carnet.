import { describe, expect, it } from "vitest";
import { countWords, docStats } from "./stats";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("statistiques de page", () => {
  it("compte mots, titres et cases", () => {
    const s = docStats({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Intro" }] },
        p("Bonjour le monde — ceci est un test."),
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Suite" }] },
        {
          type: "taskList",
          content: [
            { type: "taskItem", attrs: { checked: true }, content: [p("fait")] },
            { type: "taskItem", attrs: { checked: false }, content: [p("à faire")] },
          ],
        },
      ],
    });
    expect(s.headings.map((h) => [h.level, h.text])).toEqual([[1, "Intro"], [2, "Suite"]]);
    expect(s.words).toBe(12);
    expect(s.tasksDone).toBe(1);
    expect(s.tasksTotal).toBe(2);
    expect(s.minutes).toBe(1);
  });
  it("document vide", () => {
    expect(docStats(null)).toMatchObject({ words: 0, minutes: 0, headings: [] });
  });
});

describe("countWords", () => {
  it("ignore la ponctuation isolée", () => {
    expect(countWords("Bonjour , le monde – 42 !")).toBe(4);
    expect(countWords("   ")).toBe(0);
  });
});
