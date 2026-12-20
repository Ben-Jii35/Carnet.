import { describe, expect, it } from "vitest";
import { taskTexts, uncheckedTasks, type JNode } from "./carryOverTasks";

const item = (text: string, checked: boolean, sub?: JNode[]): JNode => ({
  type: "taskItem",
  attrs: { checked },
  content: [{ type: "paragraph", content: [{ type: "text", text }] }, ...(sub ? [{ type: "taskList", content: sub }] : [])],
});
const doc = (...items: JNode[]): JNode => ({ type: "doc", content: [{ type: "taskList", content: items }] });

describe("reprise des cases non cochées", () => {
  it("garde les cases ouvertes et retire les sous-cases cochées", () => {
    const d = doc(item("Appeler Paul", false, [item("fait", true), item("à faire", false)]), item("Courses", true), item("Lire", false));
    const r = uncheckedTasks(d, new Set());
    expect(r.map((n) => n.content?.[0].content?.[0].text)).toEqual(["Appeler Paul", "Lire"]);
    expect(r[0].content?.[1].content).toHaveLength(1);
  });

  it("ignore ce qui est déjà repris", () => {
    const today = doc(item("Lire", false));
    expect(uncheckedTasks(doc(item("Lire", false), item("Écrire", false)), taskTexts(today))).toHaveLength(1);
    expect(uncheckedTasks(null, new Set())).toEqual([]);
  });
});
