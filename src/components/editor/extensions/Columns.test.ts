// @vitest-environment jsdom
import { Editor, type JSONContent } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { docToMarkdown, htmlToDoc, markdownToDoc } from "../markdown";
import { moveBlock } from "./BlockMove";
import { dropBeside, resized, unwrapSingleColumns } from "./Columns";
import { buildExtensions } from "./index";

const p = (text?: string): JSONContent => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const col = (width: number, ...content: JSONContent[]): JSONContent => ({ type: "column", attrs: { width }, content });
const cols = (...content: JSONContent[]): JSONContent => ({ type: "columns", content });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

let ed: Editor;
const open = (d: JSONContent) => (ed = new Editor({ extensions: buildExtensions(), content: d }));
afterEach(() => ed?.destroy());

/** Forme courte : « a | b+c » pour deux colonnes, un texte par bloc sinon. */
const shape = () =>
  (ed.getJSON().content ?? []).map((n) => {
    const text = (x: JSONContent): string => x.text ?? (x.content ?? []).map(text).join("");
    const node = n as JSONContent;
    return node.type === "columns" ? node.content!.map((c) => c.content!.map(text).join("+")).join(" | ") : text(node);
  });
const posOf = (text: string) => {
  let at = -1;
  ed.state.doc.descendants((n, pos) => void (n.isText && n.text === text && (at = pos)));
  return at;
};
const backspace = () => ed.view.someProp("handleKeyDown", (f) => f(ed.view, new KeyboardEvent("keydown", { key: "Backspace" })));

describe("colonnes", () => {
  it("une ligne vide devient des colonnes vides, un bloc rempli passe à gauche", () => {
    open(doc(p(), p("fin")));
    ed.chain().setTextSelection(1).setColumns(3).run();
    expect(shape()).toEqual([" |  | ", "fin"]);
    expect(ed.state.selection.$from.index(1)).toBe(0);
    ed.destroy();
    open(doc(p("a"), p("fin")));
    ed.chain().setTextSelection(1).setColumns(2).insertContent("b").run();
    expect(shape()).toEqual(["a | b", "fin"]);
    expect(ed.can().setColumns(2)).toBe(false);
  });

  it("le document reste valide et une page sans colonnes ne change pas", () => {
    const old = doc({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "T" }] }, { type: "bulletList", content: [{ type: "listItem", content: [p("x")] }] }, p("y"));
    open(old);
    ed.state.doc.check();
    expect(ed.getJSON()).toMatchObject(old);
  });

  it("aller-retour Markdown et HTML : texte, largeurs, listes, images et colonne vide", () => {
    const d = doc(
      p("avant"),
      cols(
        col(1.4, { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Pour" }] }, { type: "bulletList", content: [{ type: "listItem", content: [p("un")] }, { type: "listItem", content: [p("deux")] }] }),
        col(0.6, { type: "callout", attrs: { variant: "conseil" }, content: [p("dedans")] }, { type: "image", attrs: { fileId: "abc123", alt: "photo" } }, p("Contre")),
        col(1, p()),
      ),
      p("après"),
    );
    open(d);
    const full = ed.getJSON();
    const md = docToMarkdown(full);
    for (const s of ["avant", "## Pour", "- un", "- deux", "dedans", "carnet-file:abc123", "Contre", "après"]) expect(md).toContain(s);
    const back = markdownToDoc(md);
    ed.schema.nodeFromJSON(back).check();
    expect(back).toMatchObject(d);
    const fromHtml = htmlToDoc(ed.getHTML());
    expect(fromHtml.content![1].content!.map((c) => [c.attrs!.width, c.content!.length])).toEqual([[1.4, 2], [0.6, 3], [1, 1]]);
  });

  it("retour arrière dans une colonne vide la retire ; dans une colonne remplie, ne casse rien", () => {
    open(doc(cols(col(1, p("a")), col(1, p()), col(1, p("c"))), p("fin")));
    ed.commands.setTextSelection(posOf("a") + 5);
    expect(backspace()).toBe(true);
    expect(shape()).toEqual(["a | c", "fin"]);
    ed.commands.setTextSelection(posOf("c"));
    expect(backspace()).toBe(true);
    expect(shape()).toEqual(["a | c", "fin"]);
  });

  it("une colonne seule redevient des blocs normaux, le curseur reste en place", () => {
    open(doc(p("x"), cols(col(1, p("a"), p("b")), col(1, p())), p("fin")));
    ed.commands.setTextSelection(posOf("b") + 5);
    backspace();
    expect(shape()).toEqual(["x", "a", "b", "fin"]);
    expect(ed.state.selection.$from.parent.textContent).toBe("b");
    ed.state.doc.check();
  });

  it("dépose un bloc à droite d'un autre, puis entre deux colonnes", () => {
    open(doc(p("a"), p("b"), p("c")));
    const move = (text: string, target: { pos: number; index: number | null }) => {
      const sel = NodeSelection.create(ed.state.doc, posOf(text) - 1);
      const tr = dropBeside(ed.state, target, Fragment.from(sel.node), (t) => t.delete(t.mapping.map(sel.from, 1), t.mapping.map(sel.to, -1)));
      ed.view.dispatch(ed.state.tr.setSelection(sel));
      if (tr) ed.view.dispatch(dropBeside(ed.state, target, Fragment.from(sel.node), (t) => t.delete(t.mapping.map(sel.from, 1), t.mapping.map(sel.to, -1)))!.setMeta("uiEvent", "drop"));
      return !!tr;
    };
    expect(move("a", { pos: 3, index: null })).toBe(true);
    expect(shape()).toEqual(["b | a", "c"]);
    expect(move("c", { pos: 0, index: 1 })).toBe(true);
    expect(shape()[0]).toBe("b | c | a");
    // La colonne vidée disparaît.
    expect(move("b", { pos: 0, index: 3 })).toBe(true);
    expect(shape()[0]).toBe("c | a | b");
    ed.state.doc.check();
  });

  it("Alt + flèche déplace le bloc dans sa colonne", () => {
    open(doc(cols(col(1, p("a"), p("b")), col(1, p("c"))), p("fin")));
    ed.commands.setTextSelection(posOf("b"));
    expect(moveBlock(ed.state, -1, ed.view.dispatch)).toBe(true);
    expect(shape()).toEqual(["b+a | c", "fin"]);
    expect(moveBlock(ed.state, -1)).toBe(false);
  });

  it("coller des colonnes dans une colonne garde tout le texte", () => {
    open(doc(cols(col(1, p("a")), col(1, p("b"))), cols(col(1, p()), col(1, p("z"))), p("fin")));
    const slice = ed.state.doc.slice(0, ed.state.doc.firstChild!.nodeSize);
    ed.commands.setTextSelection(ed.state.doc.firstChild!.nodeSize + 3);
    ed.view.dispatch(ed.state.tr.replaceSelection(slice));
    const all = shape().join();
    for (const s of ["a", "b", "z", "fin"]) expect(all.split(s).length - 1).toBe("ab".includes(s) ? 2 : 1);
    ed.state.doc.check();
  });

  it("largeurs : bornées, et le total ne change pas", () => {
    expect(resized([1, 1, 1], 0, 0.1)).toEqual([1.2, 0.8, 1]);
    expect(resized([1, 1], 0, 5)).toEqual([1.7, 0.3]);
  });

  it("extraire une sélection prise dans une colonne ne garde que ses blocs", () => {
    expect(unwrapSingleColumns([cols(col(1, p("a"), p("b")))])).toEqual([p("a"), p("b")]);
  });
});
