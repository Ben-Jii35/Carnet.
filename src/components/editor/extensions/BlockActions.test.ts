// @vitest-environment jsdom
import { getSchema } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { buildExtensions } from "./index";
import { deleteBlocks, duplicateBlocks, insertLine, moveBlocks, rangeAt, turnBlocks, type BlockKind } from "./BlockActions";

const schema = getSchema(buildExtensions());
const p = (t = "") => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] });
const li = (...content: object[]) => ({ type: "listItem", content });
const ul = (...content: object[]) => ({ type: "bulletList", content });
const state = (...content: object[]) => EditorState.create({ doc: schema.nodeFromJSON({ type: "doc", content }) });

/** Forme courte : « bulletList(listItem(paragraph:A)) ». */
const show = (n: PMNode): string => {
  if (n.isTextblock) return `${n.type.name}${n.attrs.level ?? ""}:${n.textContent}`;
  const kids: string[] = [];
  n.forEach((c) => kids.push(show(c)));
  return kids.length ? `${n.type.name}(${kids.join(" ")})` : n.type.name;
};
const body = (doc: PMNode) => {
  doc.check();
  return show(doc).slice(4, -1);
};
const turn = (s: EditorState, kind: BlockKind) => body(turnBlocks(s, { from: 0, to: s.doc.content.size }, kind).doc);

describe("blocs visés par la poignée", () => {
  const s = state(p("A"), p("B"), p("C"), p("D"));
  const select = (from: number, to: number) => s.apply(s.tr.setSelection(TextSelection.create(s.doc, from, to)));
  it("un seul bloc sans sélection, tous ceux de la sélection s'il en fait partie", () => {
    expect(rangeAt(s, 3)).toEqual({ from: 3, to: 6 });
    expect(rangeAt(select(1, 8), 3)).toEqual({ from: 0, to: 9 });
    expect(rangeAt(select(1, 8), 9)).toEqual({ from: 9, to: 12 });
  });
  it("une sélection qui s'arrête au début du bloc suivant ne le prend pas", () => {
    expect(rangeAt(select(1, 7), 0)).toEqual({ from: 0, to: 6 });
  });
  it("hors du document : rien", () => {
    expect(rangeAt(s, -1)).toBeNull();
    expect(rangeAt(s, 999)).toBeNull();
  });
});

describe("transformer un bloc", () => {
  it("texte vers titre, liste, citation, encadré et code", () => {
    const s = state(p("A"), p("B"));
    expect(turn(s, "h2")).toBe("heading2:A heading2:B");
    expect(turn(s, "tasks")).toBe("taskList(taskItem(paragraph:A) taskItem(paragraph:B))");
    expect(turn(s, "quote")).toBe("blockquote(paragraph:A paragraph:B)");
    expect(turn(s, "callout")).toBe("callout(paragraph:A paragraph:B)");
    expect(turn(s, "code")).toBe("codeBlock:A\nB");
  });
  it("garde les sous-listes en changeant de type de liste, et tout le texte en la défaisant", () => {
    const s = state(ul(li(p("A"), ul(li(p("B")))), li(p("C"))));
    expect(turn(s, "tasks")).toBe("taskList(taskItem(paragraph:A taskList(taskItem(paragraph:B))) taskItem(paragraph:C))");
    expect(turn(s, "text")).toBe("paragraph:A paragraph:B paragraph:C");
  });
  it("ne perd pas une image rangée dans une liste ou une citation", () => {
    const image = { type: "image", attrs: { src: "x.png" } };
    const s = state({ type: "blockquote", content: [image, p("A")] });
    expect(turn(s, "bullets")).toBe("bulletList(listItem(paragraph: image) listItem(paragraph:A))");
    expect(turn(state(ul(li(p("A"), image))), "code")).toBe("codeBlock:A image");
  });
  it("garde le gras et une ligne vide", () => {
    const s = state({ type: "paragraph", content: [{ type: "text", text: "A", marks: [{ type: "bold" }] }] });
    expect(turnBlocks(s, { from: 0, to: 3 }, "h1").doc.firstChild!.firstChild!.marks[0].type.name).toBe("bold");
    expect(turn(state(p()), "code")).toBe("codeBlock:");
  });
});

describe("ajouter, dupliquer, déplacer, supprimer", () => {
  const s = state(p("A"), p("BB"), p("C"));
  const b = { from: 3, to: 7 };
  it("ajoute une ligne et y place le curseur", () => {
    for (const [dir, want] of [[-1, "paragraph:A paragraph: paragraph:BB paragraph:C"], [1, "paragraph:A paragraph:BB paragraph: paragraph:C"]] as const) {
      const tr = insertLine(s, b, dir);
      expect(body(tr.doc)).toBe(want);
      expect(tr.selection.$from.parent.content.size).toBe(0);
    }
  });
  it("duplique et déplace", () => {
    expect(body(duplicateBlocks(s, b).doc)).toBe("paragraph:A paragraph:BB paragraph:BB paragraph:C");
    for (const [dir, want] of [[-1, "paragraph:BB paragraph:A paragraph:C"], [1, "paragraph:A paragraph:C paragraph:BB"]] as const) {
      const tr = moveBlocks(s, b, dir)!;
      expect(body(tr.doc)).toBe(want);
      expect(tr.selection.$from.parent.textContent).toBe("BB");
    }
    expect(moveBlocks(s, { from: 0, to: 3 }, -1)).toBeNull();
    expect(moveBlocks(s, { from: 7, to: 10 }, 1)).toBeNull();
  });
  it("supprime, en laissant une ligne dans une page vidée", () => {
    expect(body(deleteBlocks(s, b).doc)).toBe("paragraph:A paragraph:C");
    expect(body(deleteBlocks(s, { from: 0, to: 10 }).doc)).toBe("paragraph:");
  });
  it("vide une colonne, puis la retire", () => {
    const col = (...content: object[]) => ({ type: "column", content });
    const at = { from: 2, to: 5 };
    const c = state({ type: "columns", content: [col(p("A")), col(p("B"))] });
    expect(body(deleteBlocks(c, at).doc)).toBe("columns(column(paragraph:) column(paragraph:B))");
    const empty = state({ type: "columns", content: [col(p()), col(p("B")), col(p("C"))] });
    expect(body(deleteBlocks(empty, { from: 2, to: 4 }).doc)).toBe("columns(column(paragraph:B) column(paragraph:C))");
  });
});
