import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { sortListTr } from "./listSort";

const schema = getSchema([StarterKit, TaskList, TaskItem]);
const li = (t: string) => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
const ti = (t: string, checked: boolean) => ({ type: "taskItem", attrs: { checked }, content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });

function stateWith(list: object) {
  const doc = schema.nodeFromJSON({ type: "doc", content: [list] });
  return EditorState.create({ doc, selection: TextSelection.create(doc, 4) });
}

describe("trier une liste", () => {
  it("par ordre alphabétique, nombres dans l'ordre naturel", () => {
    const st = stateWith({ type: "bulletList", content: [li("Étape 10"), li("banane"), li("Étape 2"), li("Abricot")] });
    const tr = sortListTr(st, "alpha")!;
    const texts: string[] = [];
    tr.doc.firstChild!.forEach((n) => texts.push(n.textContent));
    expect(texts).toEqual(["Abricot", "banane", "Étape 2", "Étape 10"]);
  });
  it("cases cochées en bas, sans changer l'ordre du reste", () => {
    const st = stateWith({ type: "taskList", content: [ti("a", true), ti("b", false), ti("c", true), ti("d", false)] });
    const tr = sortListTr(st, "checkedLast")!;
    const texts: string[] = [];
    tr.doc.firstChild!.forEach((n) => texts.push(n.textContent));
    expect(texts).toEqual(["b", "d", "a", "c"]);
    expect(sortListTr(EditorState.create({ doc: tr.doc, selection: TextSelection.create(tr.doc, 4) }), "checkedLast")).toBeNull();
  });
});
