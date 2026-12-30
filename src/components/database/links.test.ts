import { describe, expect, it } from "vitest";
import type { Database, Property, Row } from "../../api/types";
import { linkedIds, reverseEdits, rollupResult } from "./links";
import { applyView, cellText, filesOf, filterOps, isComputed, scalar, splittable, valueType } from "./logic";

const prop = (id: string, type: Property["type"], options: Property["options"] = {}, databaseId = "clients") => ({ id, databaseId, name: id, type, options, position: 0 }) as Property;
const row = (id: string, values: Row["values"] = {}) => ({ page: { id, title: id, position: 0, createdAt: new Date(2026, 11, 30, 9).getTime(), updatedAt: new Date(2026, 11, 31, 23).getTime() }, values }) as unknown as Row;
const base = (id: string, properties: Property[], rows: Row[], linked: Database[] = []) => ({ page: { id }, properties, rows, views: [], linked }) as unknown as Database;

const bills = base(
  "factures",
  [prop("montant", "number", { format: "euro" }, "factures"), prop("date", "date", {}, "factures"), prop("client", "relation", { databaseId: "clients" }, "factures")],
  [row("f1", { montant: 100, client: ["dupre"], date: "2026-03-01" }), row("f2", { montant: 50.5, client: ["dupre", "martin"], date: "2026-01-15" }), row("f3", { montant: 7 })],
);
const reverse = prop("factures", "reverse", { databaseId: "factures", propertyId: "client" });
const sum = prop("total", "rollup", { relationId: "factures", propertyId: "montant", total: "sum", format: "euro" });
const count = prop("nombre", "rollup", { relationId: "factures" });
const last = prop("dernière", "rollup", { relationId: "factures", propertyId: "date", total: "latest" });
const [dupre, martin, seul] = [row("dupre"), row("martin"), row("seul")];
const clients = base("clients", [reverse, sum, count, last], [dupre, martin, seul], [bills]);
const titles = new Map([["f1", "Facture 1"], ["f2", "Facture 2"]]);
const plain = (s: string) => s.replace(/\s/g, " ");

describe("relation vue de l'autre côté", () => {
  it("retrouve les fiches qui pointent vers celle-ci", () => {
    expect(linkedIds(clients, dupre, reverse)).toEqual(["f1", "f2"]);
    expect(linkedIds(clients, seul, reverse)).toEqual([]);
    expect(scalar(clients, dupre, reverse, titles)).toBe("Facture 1, Facture 2");
    expect(scalar(clients, seul, reverse, titles)).toBeNull();
  });
  it("une base liée absente ne casse rien", () => {
    const alone = { ...clients, linked: [] };
    expect(linkedIds(alone, dupre, reverse)).toEqual([]);
    expect(rollupResult(alone, dupre, sum)).toEqual({ value: null, text: "" });
  });
  it("choisir des fiches ne touche que les relations concernées", () => {
    const { next, old } = reverseEdits(clients, reverse, { dupre: ["f2", "f3"] });
    expect(next).toEqual({ f1: null, f3: ["dupre"] });
    expect(old).toEqual({ f1: ["dupre"], f3: null });
    // Deux lignes d'un coup, sur la même facture : les deux changements se cumulent.
    expect(reverseEdits(clients, reverse, { dupre: ["f1"], martin: [] }).next).toEqual({ f2: null });
  });
});

describe("total d'une relation", () => {
  it("additionne, compte, et donne la dernière date", () => {
    expect(rollupResult(clients, dupre, sum)).toMatchObject({ value: 150.5 });
    expect(plain(rollupResult(clients, dupre, sum).text)).toBe("150,50 €");
    expect(rollupResult(clients, dupre, count)).toEqual({ value: 2, text: "2" });
    expect(rollupResult(clients, seul, count)).toEqual({ value: 0, text: "0" });
    expect(rollupResult(clients, dupre, last)).toEqual({ value: "2026-03-01", text: "1 mars 2026" });
    expect(cellText(clients, dupre, sum)).toBe("150,5");
  });
  it("se filtre et se trie comme un nombre ou une date", () => {
    expect([sum, count, last].map((p) => valueType(clients, p))).toEqual(["number", "number", "date"]);
    const ids = (c: object) => applyView(clients, c).map((r) => r.page.id);
    expect(ids({ filters: [{ propertyId: "total", op: "gt", value: "60" }] })).toEqual(["dupre"]);
    expect(ids({ filters: [{ propertyId: "dernière", op: "before", value: "2026-02-01" }] })).toEqual(["martin"]);
    expect(ids({ sorts: [{ propertyId: "nombre", direction: "desc" }] })).toEqual(["dupre", "martin", "seul"]);
  });
});

describe("autres colonnes remplies par Carnet", () => {
  const created = prop("créée", "created");
  const modified = prop("modifiée", "modified");
  const file = prop("pièces", "file");
  it("date de création et de modification", () => {
    expect(scalar(clients, dupre, created)).toBe("2026-12-30");
    expect(scalar(clients, dupre, modified)).toBe("2026-12-31");
    expect([created, modified, sum, reverse].every(isComputed)).toBe(true);
    expect(isComputed(file)).toBe(false);
  });
  it("fichiers : leurs noms, et un contenu illisible est ignoré", () => {
    const r = row("x", { pièces: [{ fileId: "a", name: "bail.pdf", mime: "application/pdf" }, null, { name: "sans fichier" }] });
    expect(filesOf(r.values.pièces)).toHaveLength(1);
    expect(scalar(clients, r, file)).toBe("bail.pdf");
    expect(filterOps(file).map((o) => o.op)).toEqual(["empty", "not_empty"]);
    expect(splittable(base("b", [file, created], []))).toEqual([created]);
  });
});
