import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database, PageMeta, Property, Row } from "../../api/types";
import { localToday, refTo, renameRefs, runFormula, type FValue } from "./formula";
import { applyView, formatScalar, formulaResult, scalar, valueType } from "./logic";
import { recipes } from "./recipes";
import { computeTotal, totalKinds } from "./totals";

const run = (expression: string, vals: Record<string, FValue> = {}) => runFormula(expression, (n) => vals[n] ?? null);

const page = (id: string, title: string): PageMeta => ({
  id, title, position: Number(id), parentId: "db", kind: "document", icon: null, isFavorite: false, isLocked: false,
  isTemplate: false, coverFile: null, createdAt: 0, updatedAt: 0, trashedAt: null,
});
const prop = (id: string, name: string, type: Property["type"], options: Property["options"] = {}): Property => ({ id, name, type, options, databaseId: "db", position: 0 });
const formula = (id: string, name: string, expression: string, options: Property["options"] = {}) => prop(id, name, "formula", { ...options, expression });
const base = (properties: Property[], rows: Record<string, unknown>[]): Database => ({
  page: { ...page("0", "Base"), kind: "database", parentId: null },
  properties,
  views: [],
  rows: rows.map((values, i): Row => ({ page: page(String(i + 1), `Ligne ${i + 1}`), values })),
});

afterEach(() => vi.useRealTimers());

describe("écriture des formules", () => {
  it("propriétés entre crochets ou nues, « = » de tête et points-virgules", () => {
    const v = { Prix: 10, "Prix unitaire": 3, Fait: true };
    expect(run("[Prix] * 2", v)).toEqual({ value: 20 });
    expect(run("Prix * 2", v)).toEqual({ value: 20 });
    expect(run("=[Prix unitaire] + 1", v)).toEqual({ value: 4 });
    expect(run('si([Fait] ; "oui" ; "non")', v)).toEqual({ value: "oui" });
    expect(run("[Prix] = 10", v)).toEqual({ value: true });
  });
  it("fonctions en français", () => {
    expect(run("arrondi(10 / 3, 2)")).toEqual({ value: 3.33 });
    expect(run("somme(1, 2, 3)")).toEqual({ value: 6 });
    expect(run("moyenne(2, 4)")).toEqual({ value: 3 });
    expect(run('joursEntre("2026-01-10", "2026-01-01")')).toEqual({ value: 9 });
    expect(run('ajouterJours("2026-12-30", 3)')).toEqual({ value: "2027-01-02" });
    expect(run('année("2026-01-01")')).toEqual({ value: 2026 });
    expect(run('dateAdd("2026-01-31", 1, "mois")')).toEqual({ value: "2026-02-28" });
  });
  it("aujourd'hui suit l'heure locale", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 22, 0, 30) });
    expect(localToday()).toBe("2026-12-22");
    expect(run("aujourdhui()")).toEqual({ value: "2026-12-22" });
  });
  it("explique les erreurs, et ne montre jamais NaN", () => {
    expect(run("[Prix * 2")).toEqual({ error: "Crochet non fermé" });
    expect(run("[Prix] * 1,2")).toHaveProperty("error", expect.stringContaining("1.2"));
    expect(run('"abc" * 2')).toEqual({ value: null });
  });
});

describe("propriété renommée", () => {
  const rename = (e: string) => renameRefs(e, (n) => n === "Prix", "Prix HT");
  it("suit dans toutes les écritures, sans toucher au reste", () => {
    expect(rename('[Prix] * 2 + prop("Prix") - Prix')).toBe("[Prix HT] * 2 + [Prix HT] - [Prix HT]");
    expect(rename('si([Autre] > 1, "Prix", "[Prix]")')).toBe('si([Autre] > 1, "Prix", "[Prix]")');
    expect(rename("[Prix")).toBe("[Prix");
  });
  it("un nom avec un crochet reste citable", () => {
    expect(refTo("A [b]")).toBe('prop("A [b]")');
    expect(run(refTo('A] "b"'), { 'A] "b"': 5 })).toEqual({ value: 5 });
  });
});

describe("formules d'une base", () => {
  const px = prop("px", "Prix", "number", { format: "euro" });
  const qt = prop("qt", "Quantité", "number");
  const tt = formula("tt", "Total", "[Prix] * [quantite]", { format: "euro" });
  const db = base([px, qt, tt], [{ px: 2, qt: 3 }, { px: 10, qt: 1 }, {}]);

  it("trouve une propriété sans accents ni majuscules, et une autre formule", () => {
    const ttc = formula("tc", "TTC", "[Total] * 2");
    const d = { ...db, properties: [...db.properties, ttc] };
    expect(scalar(d, d.rows[0], ttc)).toBe(12);
  });
  it("signale une propriété inconnue et une boucle", () => {
    const a = formula("a", "A", "[B] + 1");
    const b = formula("b", "B", "[A] + 1");
    const d = base([a, b, formula("c", "C", "[Rien]")], [{}]);
    expect(formulaResult(d, d.rows[0], a)).toHaveProperty("error", expect.stringContaining("dépend d'elle-même"));
    expect(formulaResult(d, d.rows[0], d.properties[2])).toEqual({ error: "Propriété inconnue : Rien" });
  });
  it("met en forme et filtre selon le résultat", () => {
    expect(formatScalar(tt, 6)).toMatch(/6,00\s€/);
    expect(valueType(db, tt)).toBe("number");
    expect(applyView(db, { filters: [{ propertyId: "tt", op: "gt", value: "6" }] })).toHaveLength(1);
    const late = formula("l", "Suite", "ajouterJours([Date], 1)");
    const d = base([prop("d", "Date", "date"), late], [{ d: "2026-01-01" }, { d: "2026-03-01" }, {}]);
    expect(valueType(d, late)).toBe("date");
    expect(applyView(d, { filters: [{ propertyId: "l", op: "before", value: "2026-02-01" }] })).toHaveLength(1);
  });
  it("chaque exemple proposé se calcule", () => {
    const d = base(
      [px, qt, tt, prop("d1", "Début", "date"), prop("d2", "Fin", "date"), prop("c", "Fait", "checkbox"), prop("s", "Statut", "select", { choices: [{ id: "x", name: 'Dit "ok"', color: "gray" }] })],
      [{ px: 2, qt: 3, d1: "2020-01-01", d2: "2020-01-05", c: true, s: "x" }],
    );
    const all = recipes(d, tt);
    expect(all).toHaveLength(8);
    const values = all.map((r) => formulaResult(d, d.rows[0], { ...tt, options: { expression: r.expression } }));
    expect(values.filter((v) => "error" in v)).toEqual([]);
    expect(values[3]).toEqual({ value: 4 });
    expect(values.at(-2)).toEqual({ value: "✓" });
  });
});

describe("totaux", () => {
  const n = prop("n", "Montant", "number");
  const c = prop("c", "Fait", "checkbox");
  const d = prop("d", "Date", "date");
  const db = base([n, c, d], [{ n: 0.1, c: true, d: "2026-03-01" }, { n: 0.2, d: "2026-01-01" }, { n: 3 }, {}]);
  const total = (p: Property, k: Parameters<typeof computeTotal>[3], rows = db.rows) => computeTotal(db, rows, p, k);

  it("nombres, en ignorant les cellules vides", () => {
    expect(total(n, "sum")).toBe("3,3");
    expect(total(n, "avg")).toBe("1,1");
    expect(total(n, "median")).toBe("0,2");
    expect(total(n, "max")).toBe("3");
    expect(total(n, "empty")).toBe("1");
    expect(total(n, "sum", [])).toBe("0");
    expect(total(n, "avg", [])).toBe("");
  });
  it("cases et dates", () => {
    expect(total(c, "checked")).toBe("1");
    expect(total(c, "checkedPct")).toMatch(/^25\s%$/);
    expect(total(d, "earliest")).toContain("2026");
    expect(total(d, "earliest")).toContain("janv");
  });
  it("propose des calculs adaptés au résultat d'une formule", () => {
    const f = formula("f", "Double", "[Montant] * 2");
    expect(totalKinds({ ...db, properties: [...db.properties, f] }, f)).toContain("sum");
    expect(totalKinds(db, c)).not.toContain("sum");
  });
});
