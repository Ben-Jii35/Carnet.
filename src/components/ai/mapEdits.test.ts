import { describe, expect, it } from "vitest";
import { normalize, toMarkdownList, type MindDoc } from "../mindmap/model";
import { applyMapEdits, readMapEdit } from "./mapEdits";
import { parseReply } from "./reply";

const n = (id: string, text: string, children: object[] = []) => ({ id, text, children });
// [1] Voyage, [2] Japon, [3] Tokyo, [4] Budget
const map = () => normalize({ root: n("root", "Voyage", [n("a", "Japon", [n("b", "Tokyo")]), n("c", "Budget")]) });
const run = (doc: MindDoc, reply: string, seen = doc) => {
  const edits = parseReply(reply).tags.map(readMapEdit);
  return applyMapEdits(doc, seen, edits.filter((e) => e !== null));
};
const text = (d: MindDoc) => toMarkdownList(d.root, true);

describe("carte mentale modifiée par l'IA", () => {
  it("garde les numéros d'origine d'une balise à l'autre", () => {
    const r = run(
      map(),
      '<edit op="add" node="4">\n- Vol\n  - **Aller**\n- Hôtel\n</edit><edit op="text" node="3">Kyoto</edit><edit op="move" node="3" to="1"/><edit op="delete" node="2"/><edit op="color" node="4">#0F7B6C</edit>',
    );
    expect(r).toMatchObject({ applied: 5, skipped: 0 });
    expect(text(r.doc)).toBe("- Voyage\n  - Budget\n    - Vol\n      - Aller\n    - Hôtel\n  - Kyoto");
    expect(r.doc.root.children[0].color).toBe("#0f7b6c");
  });
  it("refuse le centre, l'inconnu et ce que l'utilisateur a changé", () => {
    const seen = map();
    const now = map();
    now.root.children[1].text = "Mon budget";
    const r = run(now, '<edit op="delete" node="1"/><edit op="text" node="9">x</edit><edit op="text" node="4">Prix</edit><edit op="move" node="2" to="3"/>', seen);
    expect(r).toMatchObject({ applied: 0, skipped: 4 });
    expect(text(r.doc)).toBe(text(now));
  });
  it("refait toute la carte", () => {
    const r = run(map(), '<edit op="replace">```\n- Projet\n  - Idée\n```</edit>');
    expect(text(r.doc)).toBe("- Projet\n  - Idée");
  });
});
