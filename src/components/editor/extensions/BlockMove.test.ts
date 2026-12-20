import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { duplicateBlock, moveBlock, toggleTask } from "./BlockMove";

const schema = getSchema([StarterKit, TaskList, TaskItem]);
const p = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
const li = (t: string) => ({ type: "listItem", content: [p(t)] });

function stateAt(json: unknown, text: string) {
  const doc = schema.nodeFromJSON(json);
  let pos = -1;
  doc.descendants((n, at) => {
    if (pos < 0 && n.isText && n.text === text) pos = at + 1;
  });
  return EditorState.create({ doc, selection: TextSelection.create(doc, pos) });
}
const run = (s: EditorState, f: (s: EditorState, d: (tr: any) => void) => boolean) => {
  let out = s;
  f(s, (tr) => (out = s.apply(tr)));
  return out;
};
const texts = (s: EditorState) => {
  const r: string[] = [];
  s.doc.descendants((n) => void (n.isText && r.push(n.text!)));
  return r;
};
const cursorText = (s: EditorState) => s.selection.$from.parent.textContent;

describe("déplacer un bloc", () => {
  const doc = { type: "doc", content: [p("A"), p("B"), p("C")] };
  it("monte et descend un paragraphe en gardant le curseur", () => {
    const up = run(stateAt(doc, "B"), (s, d) => moveBlock(s, -1, d));
    expect(texts(up)).toEqual(["B", "A", "C"]);
    expect(cursorText(up)).toBe("B");
    const down = run(stateAt(doc, "B"), (s, d) => moveBlock(s, 1, d));
    expect(texts(down)).toEqual(["A", "C", "B"]);
    expect(cursorText(down)).toBe("B");
  });
  it("s'arrête aux bords", () => {
    expect(moveBlock(stateAt(doc, "A"), -1)).toBe(false);
    expect(moveBlock(stateAt(doc, "C"), 1)).toBe(false);
  });
  it("déplace un élément dans sa liste", () => {
    const list = { type: "doc", content: [{ type: "bulletList", content: [li("un"), li("deux"), li("trois")] }] };
    const s = run(stateAt(list, "trois"), (s, d) => moveBlock(s, -1, d));
    expect(texts(s)).toEqual(["un", "trois", "deux"]);
    expect(moveBlock(stateAt(list, "un"), -1)).toBe(false);
  });
  it("duplique le bloc", () => {
    const s = run(stateAt(doc, "A"), duplicateBlock);
    expect(texts(s)).toEqual(["A", "A", "B", "C"]);
    expect(s.selection.from).toBeGreaterThan(3);
  });
  it("coche une case avec Ctrl Entrée", () => {
    const tasks = { type: "doc", content: [{ type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [p("faire")] }] }] };
    const s = run(stateAt(tasks, "faire"), toggleTask);
    expect(s.doc.firstChild!.firstChild!.attrs.checked).toBe(true);
    expect(toggleTask(stateAt(doc, "A"))).toBe(false);
  });
});
