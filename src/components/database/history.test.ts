import { describe, expect, it } from "vitest";
import type { PageMeta, Property, Row } from "../../api/types";
import { History } from "./history";
import { bulkValues, commonValue, toggleRow } from "./selection";

const setup = () => {
  const h = new History();
  const log: string[] = [];
  const change = (name: string, key?: string) => ({ key, undo: async () => log.push(`-${name}`), redo: async () => log.push(`+${name}`) });
  return { h, log, change };
};

describe("annuler et rétablir", () => {
  it("défait dans l'ordre inverse, refait, et oublie la suite après un nouveau changement", async () => {
    const { h, log, change } = setup();
    h.record(change("a"));
    h.record(change("b"));
    // Sans attendre : les étapes se suivent quand même.
    await Promise.all([h.undo(), h.undo(), h.redo()]);
    expect(log).toEqual(["-b", "-a", "+a"]);
    h.record(change("c"));
    expect(await h.redo()).toBe(false);
    await h.undo();
    expect(log.at(-1)).toBe("-c");
  });
  it("réunit une frappe rapide en un seul changement", async () => {
    const { h, log, change } = setup();
    h.record(change("1", "filtre"), 0);
    h.record(change("2", "filtre"), 500);
    h.record(change("3", "filtre"), 5000);
    await h.undo();
    await h.undo();
    expect(log).toEqual(["-3", "-1"]);
    expect(await h.undo()).toBe(false);
    await h.redo();
    expect(log.at(-1)).toBe("+2");
  });
  it("oublie un changement impossible à défaire, et continue", async () => {
    const { h, log, change } = setup();
    h.record(change("a"));
    h.record({ undo: () => Promise.reject(new Error("non")), redo: async () => {} });
    await expect(h.undo()).rejects.toThrow("non");
    expect(await h.undo()).toBe(true);
    expect(log).toEqual(["-a"]);
  });
  it("le bouton « Annuler » d'un message ne défait que son changement", async () => {
    const { h, log, change } = setup();
    const a = change("a");
    h.record(a);
    h.record(change("b"));
    expect(await h.undoIfLast(a)).toBe(false);
    await h.undo();
    expect(await h.undoIfLast(a)).toBe(true);
    expect(log).toEqual(["-b", "-a"]);
  });
});

describe("sélection", () => {
  const order = ["a", "b", "c", "d"];
  it("coche une ligne, puis une plage avec Maj", () => {
    const one = toggleRow(new Set(), order, "b", null, false);
    expect([...toggleRow(one, order, "d", "b", true)]).toEqual(["b", "c", "d"]);
    expect([...toggleRow(new Set(["d"]), order, "a", "d", true)].sort()).toEqual(order);
    expect([...toggleRow(one, order, "b", "b", false)]).toEqual([]);
    // Dernière ligne cochée cachée par un filtre : simple clic.
    expect([...toggleRow(new Set(), order, "c", "z", true)]).toEqual(["c"]);
  });

  const rows = [["x", "y"], ["y"], ["y", "z"]].map((tags, i) => ({ page: { id: String(i) } as PageMeta, values: { t: tags, n: i ? 5 : 4 } }) as Row);
  const tags = { id: "t", type: "multi_select" } as Property;
  const n = { id: "n", type: "number" } as Property;
  it("valeur commune, et modification qui garde les étiquettes propres à chaque ligne", () => {
    expect(commonValue(rows, tags)).toEqual(["y"]);
    expect(commonValue(rows, n)).toBeUndefined();
    expect(commonValue(rows.slice(1), n)).toBe(5);
    expect(bulkValues(rows, tags, ["y", "w"])).toEqual({ 0: ["x", "y", "w"], 1: ["y", "w"], 2: ["y", "z", "w"] });
    expect(bulkValues(rows, tags, null)).toEqual({ 0: null, 1: null, 2: null });
    expect(bulkValues(rows, tags, [])).toEqual({ 0: ["x"], 1: null, 2: ["z"] });
    expect(bulkValues(rows, n, 7)).toEqual({ 0: 7, 1: 7, 2: 7 });
  });
});
