// @vitest-environment jsdom
import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { buildExtensions } from "./extensions";
import { tableRows } from "./tableToDatabase";

const schema = getSchema(buildExtensions());
const cell = (text: string, type = "tableCell", attrs = {}) => ({ type, attrs, content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }] });
const table = (...rows: object[][]) => schema.nodeFromJSON({ type: "table", content: rows.map((content) => ({ type: "tableRow", content })) });

describe("tableau transformé en base", () => {
  it("l'en-tête donne les colonnes, les lignes vides sont ignorées", () => {
    const head = ["Fruit", ""].map((x) => cell(x, "tableHeader"));
    expect(tableRows(table(head, [cell("Pomme"), cell("2")], [cell(""), cell("")]))).toEqual([["Fruit", "Colonne 2"], ["Pomme", "2"]]);
  });
  it("sans en-tête, rien n'est perdu", () => {
    expect(tableRows(table([cell("Pomme"), cell("2")]))).toEqual([["Nom", "Colonne 2"], ["Pomme", "2"]]);
  });
  it("une cellule fusionnée remplit toutes ses cases", () => {
    const head = [cell("A", "tableHeader"), cell("B", "tableHeader"), cell("C", "tableHeader")];
    expect(tableRows(table(head, [cell("x", "tableCell", { rowspan: 2 }), cell("y", "tableCell", { colspan: 2 })], [cell("1"), cell("2")]))).toEqual([["A", "B", "C"], ["x", "y", "y"], ["x", "1", "2"]]);
  });
});
