import { describe, expect, it } from "vitest";
import { applyDrawingEdits, edge, readDrawingEdit, shapesOf, type Shape } from "./drawingEdits";
import { parseReply } from "./reply";

let seq = 0;
/** Remplace Excalidraw : complète les éléments et « mesure » 10 px par caractère. */
const convert = (list: Shape[]): Shape[] =>
  list.flatMap(({ label, ...s }) => {
    const e: Shape = { id: s.id ?? `new${++seq}`, version: 1, boundElements: null, startBinding: null, endBinding: null, ...s };
    if (e.type === "text") return [{ ...e, originalText: e.text, width: e.text.length * 10, height: 20 }];
    if (!label) return [e];
    const w = label.text.length * 10;
    if (e.type !== "arrow") e.width = Math.max(e.width, w + 10);
    return [e, { id: `new${++seq}`, type: "text", text: label.text, originalText: label.text, containerId: e.id, x: e.x, y: e.y, width: w, height: 20 }];
  });
const run = (elements: Shape[], reply: string) => {
  const edits = parseReply(reply).tags.map(readDrawingEdit).filter((e) => e !== null);
  return applyDrawingEdits(elements, shapesOf(elements).map((e) => e.id), edits, convert);
};
const add = (items: object[]) => `<edit op="add">${JSON.stringify(items)}</edit>`;
const box = (id: string, x: number, text: string) => ({ id, type: "rectangle", x, y: 0, width: 100, height: 100, text });
const live = (r: { elements: Shape[] }) => shapesOf(r.elements);

describe("dessin modifié par l'IA", () => {
  it("ajoute des formes reliées, même citées avant d'exister", () => {
    const r = run([], add([{ type: "arrow", from: "a", to: "b", text: "puis" }, box("a", 0, "Un"), box("b", 300, "Deux")]));
    expect(r).toMatchObject({ applied: 3, skipped: 0 });
    const [a, b, arrow] = live(r);
    expect(arrow.startBinding.elementId).toBe(a.id);
    expect(arrow.endBinding.elementId).toBe(b.id);
    expect([arrow.x, arrow.y, arrow.points[1][0]]).toEqual([106, 50, 188]);
    expect(a.boundElements).toEqual(expect.arrayContaining([{ id: arrow.id, type: "arrow" }]));
    expect(r.elements.filter((e) => e.type === "text").map((t) => t.text)).toEqual(["Un", "Deux", "puis"]);
  });
  it("déplace une forme avec son texte et ses flèches, puis relie à l'existant", () => {
    const first = run([], add([box("a", 0, "Un"), box("b", 300, "Deux"), { type: "arrow", from: "a", to: "b" }])).elements;
    const r = run(first, `<edit op="change" shape="2">{"x":500,"text":"Trois","background":"#B2F2BB"}</edit>${add([box("c", 800, "Fin"), { type: "arrow", from: 2, to: "c" }])}`);
    expect(r).toMatchObject({ applied: 3, skipped: 0 });
    const [, b, arrow, , second] = live(r);
    expect(b).toMatchObject({ x: 500, backgroundColor: "#b2f2bb" });
    expect(arrow.points[1][0]).toBe(388);
    expect(second.startBinding.elementId).toBe(b.id);
    expect(r.elements.find((e) => e.containerId === b.id)!.text).toBe("Trois");
    expect(r.elements.filter((e) => e.containerId === b.id)).toHaveLength(1);
  });
  it("supprime une forme et son texte, et détache ses flèches", () => {
    const first = run([], add([box("a", 0, "Un"), box("b", 300, "Deux"), { type: "arrow", from: "a", to: "b" }])).elements;
    const r = run(first, '<edit op="delete" shape="1"/><edit op="delete" shape="1"/>');
    expect(r).toMatchObject({ applied: 1, skipped: 1 });
    expect(live(r)).toHaveLength(2);
    expect(live(r)[1].startBinding).toBeNull();
  });
  it("ignore ce qui est illisible sans rien laisser derrière", () => {
    const r = run([], add([{ type: "image", x: 0 }, { type: "arrow", from: "x", to: 4 }, { type: "text" }]));
    expect(r).toMatchObject({ applied: 0, skipped: 3, elements: [] });
  });
  it("les flèches partent du bord de chaque sorte de forme", () => {
    const s = { x: 0, y: 0, width: 100, height: 100 };
    expect(edge({ ...s, type: "ellipse" }, [500, 50])[0]).toBeCloseTo(106);
    expect(edge({ ...s, type: "diamond" }, [150, 150])[0]).toBeCloseTo(75 + 6 / Math.SQRT2);
  });
});
