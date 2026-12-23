// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { buildExtensions } from "../editor/extensions";
import { docToMarkdown, markdownToDoc } from "../editor/markdown";
import { alignBlocks, applyEdits, readEdit, selectedBlocks } from "./pageEdits";
import { parseReply as parse } from "./reply";

const parseReply = (raw: string) => {
  const { tags, ...rest } = parse(raw);
  const read = tags.map(readEdit);
  return { ...rest, edits: read.filter((e) => e !== null), invalid: read.filter((e) => e === null).length };
};

const editors: Editor[] = [];
const make = (md: string) => {
  const ed = new Editor({ extensions: buildExtensions(), content: markdownToDoc(md) });
  editors.push(ed);
  return ed;
};
// Un éditeur laissé ouvert garde des minuteries qui se déclenchent après la fin de jsdom.
afterEach(() => editors.splice(0).forEach((ed) => ed.destroy()));
const md = (ed: Editor) => docToMarkdown(ed.getJSON()).trim();
const run = (ed: Editor, reply: string, seen = ed.state.doc) => applyEdits(ed, seen, parseReply(reply).edits);

describe("lecture de la réponse", () => {
  it("sépare le texte des modifications", () => {
    const r = parseReply('Voilà.\n<edit op="replace" block="2" to="3">\n- a\n- b\n</edit>\n<edit op=delete block=4 />');
    expect(r.text).toBe("Voilà.");
    expect(r.open).toBe(false);
    expect(r.edits).toEqual([
      { op: "replace", block: 2, to: 3, markdown: "- a\n- b" },
      { op: "delete", block: 4, to: 4 },
    ]);
  });
  it("réponse en cours ou coupée : balise ouverte, rien d'affiché en trop", () => {
    expect(parseReply("Ok <ed").text).toBe("Ok");
    expect(parseReply('Ok <edit op="insert" after="1">du texte')).toMatchObject({ text: "Ok", open: true, edits: [] });
  });
  it("tolère les écarts des petits modèles et ignore l'illisible", () => {
    const r = parseReply('<think><edit op="delete" block="1"/></think><edit op="replace" block="1">\n```markdown\n[1] # Titre\n```\n</edit><edit op="replace" block="x">a</edit><edit op="boum">a</edit>');
    expect(r.edits).toEqual([{ op: "replace", block: 1, to: 1, markdown: "# Titre" }]);
    expect(r.invalid).toBe(2);
  });
});

describe("application à la page", () => {
  it("plusieurs modifications gardent les numéros d'origine", () => {
    const ed = make("# A\n\nun\n\ndeux\n\ntrois");
    const r = run(ed, '<edit op="insert" after="0">début</edit><edit op="replace" block="2">UN\n\nbis</edit><edit op="insert" after="2">après un</edit><edit op="delete" block="3"/><edit op="move" block="4" after="1"/>');
    expect(r).toEqual({ applied: 5, skipped: 0 });
    expect(md(ed)).toBe("début\n\n# A\n\ntrois\n\nUN\n\nbis\n\naprès un");
  });
  it("corrige des passages précis sans toucher au reste ni à la mise en forme", () => {
    const ed = make("- pain **complé**\n- lait\n\nIl fait bau et bau\n\nvoir [ici](https://a.fr) demin");
    const r = run(
      ed,
      '<edit op="text" block="1"><find>complé</find><put>complet</put></edit><edit op="text" block="1"><find>lait</find><put>lait x2</put></edit><edit op="text" block="3"><find> demin</find><put></put></edit>' +
        '<edit op="text" block="2"><find>bau</find><put>beau</put></edit><edit op="text" block="2"><find>absent</find><put>x</put></edit><edit op="delete" block="1"/>',
    );
    expect(r).toEqual({ applied: 3, skipped: 3 });
    expect(md(ed)).toBe("- pain **complet**\n- lait x2\n\nIl fait bau et bau\n\nvoir [ici](https://a.fr)");
  });
  it("un seul Ctrl Z annule tout", () => {
    const ed = make("un\n\ndeux");
    run(ed, '<edit op="replace" block="1">x</edit><edit op="insert" after="2">y</edit>');
    ed.commands.undo();
    expect(md(ed)).toBe("un\n\ndeux");
  });
  it("vider la page laisse un paragraphe", () => {
    const ed = make("un\n\ndeux");
    expect(run(ed, '<edit op="delete" block="1" to="2"/>').applied).toBe(1);
    expect(ed.state.doc.childCount).toBe(1);
    expect(ed.state.doc.textContent).toBe("");
  });
  it("refuse un bloc inconnu, visé deux fois ou protégé", () => {
    const ed = make("un\n\n![photo](https://a.fr/x.png)");
    const r = run(ed, '<edit op="replace" block="9">x</edit><edit op="replace" block="1">x</edit><edit op="delete" block="1"/><edit op="replace" block="2">x</edit>');
    expect(r).toEqual({ applied: 1, skipped: 3 });
    expect(ed.state.doc.child(1).type.name).toBe("image");
  });
  it("laisse un bloc que l'utilisateur a changé pendant la réponse", () => {
    const ed = make("un\n\ndeux\n\ntrois");
    const seen = ed.state.doc;
    ed.commands.insertContentAt(1, "MOI ");
    ed.commands.insertContentAt(0, { type: "paragraph", content: [{ type: "text", text: "nouveau" }] });
    expect(run(ed, '<edit op="replace" block="1">x</edit><edit op="replace" block="3">TROIS</edit>', seen)).toEqual({ applied: 1, skipped: 1 });
    expect(md(ed)).toBe("nouveau\n\nMOI un\n\ndeux\n\nTROIS");
  });
  it("page rouverte dans un autre éditeur : les blocs intacts sont retrouvés, les autres laissés", () => {
    const seen = make("un\n\ndeux\n\ntrois").state.doc;
    const ed = make("nouveau\n\nMOI un\n\ndeux\n\ntrois");
    expect(run(ed, '<edit op="replace" block="1">x</edit><edit op="text" block="2"><find>deux</find><put>DEUX</put></edit><edit op="move" block="3" after="0"/>', seen)).toEqual({ applied: 2, skipped: 1 });
    expect(md(ed)).toBe("trois\n\nnouveau\n\nMOI un\n\nDEUX");
  });
  it("page rouverte : deux blocs identiques ne sont pas confondus", () => {
    const seen = make("a\n\nx\n\nb\n\nx\n\nc").state.doc;
    // Le premier « x » a été supprimé : le bloc 2 n'existe plus, le bloc 4 si.
    const now = make("a\n\nb\n\nx\n\nc\n\nfin");
    const same = now.schema.nodeFromJSON(seen.toJSON());
    expect(alignBlocks(same, now.state.doc)).toEqual([0, -1, 1, 2, 3]);
    expect(run(now, '<edit op="replace" block="2">NON</edit>', seen)).toEqual({ applied: 0, skipped: 1 });
  });
  it("n'insère jamais d'image distante", () => {
    const ed = make("un");
    run(ed, '<edit op="insert" after="1">![x](https://pirate.fr/?q=secret)</edit>');
    expect(JSON.stringify(ed.getJSON())).not.toContain('"image"');
    expect(ed.state.doc.textContent).toContain("https://pirate.fr");
  });
  it("relie les [[pages]] connues", () => {
    const ed = make("un");
    applyEdits(ed, ed.state.doc, [{ op: "insert", after: 1, markdown: "voir [[Budget]]" }], (t) => (t === "Budget" ? { id: "b", title: t } : null));
    expect(JSON.stringify(ed.getJSON())).toContain('"pageLink"');
  });
  it("blocs de la sélection", () => {
    const ed = make("un\n\ndeux\n\ntrois");
    expect(selectedBlocks(ed)).toBeNull();
    ed.commands.setTextSelection({ from: 2, to: 8 });
    expect(selectedBlocks(ed)).toEqual([1, 2]);
    ed.commands.selectAll();
    expect(selectedBlocks(ed)).toEqual([1, 3]);
  });
});
