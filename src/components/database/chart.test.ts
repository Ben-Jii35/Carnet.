import { describe, expect, it } from "vitest";
import type { Database, Property, Row } from "../../api/types";
import { chartData, chartMeasures, chartShare, defaultChartGroup, slicePath } from "./chart";
import { groupRows, placeBeside, splittable } from "./logic";

const prop = (id: string, type: Property["type"], options: Property["options"] = {}): Property => ({ id, databaseId: "d", name: id, type, options, position: 0 });
const row = (id: string, values: Row["values"]): Row => ({ page: { id, title: id, position: 0, trashedAt: null } as Row["page"], values });

const statut = prop("Statut", "select", { choices: [{ id: "a", name: "À faire", color: "gray" }, { id: "b", name: "En cours", color: "blue" }, { id: "c", name: "Fini", color: "green" }] });
const db: Database = {
  page: { id: "d" } as Database["page"],
  properties: [prop("Ville", "text"), statut, prop("Prix", "number", { format: "euro" }), prop("Date", "date"), prop("Tags", "multi_select", { choices: [{ id: "x", name: "X", color: "red" }, { id: "y", name: "Y", color: "pink" }] }), prop("Double", "formula", { expression: "[Prix] * 2" }), prop("Site", "url")],
  views: [],
  rows: [
    row("1", { Ville: "Lyon", Statut: "a", Prix: 0.1, Date: "2026-02-10", Tags: ["x", "y"] }),
    row("2", { Ville: "Lyon", Statut: "a", Prix: 0.2, Date: "2026-01-05", Tags: ["x"] }),
    row("3", { Ville: "Nice", Statut: "b", Prix: -5, Date: "2026-02-20" }),
    row("4", { Ville: "Brest" }),
  ],
};
const parts = (config: object, rows = db.rows) => chartData(db, rows, config).slices.map((s) => [s.label, s.value]);

describe("diagramme", () => {
  it("propose les bonnes colonnes pour découper et additionner", () => {
    expect(splittable(db).map((p) => p.id)).toEqual(["Ville", "Statut", "Date", "Tags"]);
    expect(chartMeasures(db).map((p) => p.id)).toEqual(["Prix", "Double"]);
    expect(defaultChartGroup(db)).toBe("Statut");
  });

  it("compte les lignes dans l'ordre des choix, « Sans… » à la fin", () => {
    expect(parts({ groupBy: "Statut" })).toEqual([["À faire", 2], ["En cours", 1], ["Fini", 0], ["Sans statut", 1]]);
    // Une propriété supprimée depuis : la vue garde un découpage.
    expect(parts({ groupBy: "disparue" })[0]).toEqual(["À faire", 2]);
  });

  it("additionne une colonne, formule comprise", () => {
    expect(parts({ groupBy: "Statut", measure: "Prix" })).toEqual([["À faire", 0.3], ["En cours", -5], ["Fini", 0], ["Sans statut", 0]]);
    expect(parts({ groupBy: "Statut", measure: "Double" })[0]).toEqual(["À faire", 0.6]);
  });

  it("range les dates par mois et les textes du plus grand au plus petit", () => {
    expect(chartData(db, db.rows, { groupBy: "Date" }).slices.map((s) => [s.key, s.value])).toEqual([["2026-01", 1], ["2026-02", 2], ["", 1]]);
    expect(parts({ groupBy: "Ville" })).toEqual([["Lyon", 2], ["Brest", 1], ["Nice", 1]]);
  });

  it("camembert : ni zéro ni négatif, une couleur par part, celle du choix d'abord", () => {
    const d = chartData(db, db.rows, { groupBy: "Statut", measure: "Prix", chart: "pie" });
    expect(d.slices.map((s) => [s.label, s.color])).toEqual([["À faire", "gray"]]);
    expect(d.dropped).toBe(1);
    expect(chartData(db, db.rows, { groupBy: "Ville", chart: "pie" }).slices.map((s) => s.color)).toEqual(["blue", "orange", "teal"]);
  });

  it("regroupe les petites parts dans « Autres » sans perdre de lignes", () => {
    const many = Array.from({ length: 40 }, (_, i) => row(`l${i}`, { Ville: `V${i % 12}` }));
    const d = chartData(db, many, { groupBy: "Ville", chart: "pie" });
    expect(d.slices).toHaveLength(8);
    expect(d.slices[7]).toMatchObject({ label: "Autres (5)", color: "gray" });
    expect(d.total).toBe(40);
  });

  it("regroupe aussi un tableau par texte ou par mois", () => {
    expect(groupRows(db, db.rows, "Ville").map((g) => [g.label, g.rows.length])).toEqual([["Brest", 1], ["Lyon", 2], ["Nice", 1]]);
    expect(groupRows(db, db.rows, "Date").map((g) => g.label)).toEqual(["janvier 2026", "février 2026", "Sans date"]);
  });

  it("supporte une formule qui rend tantôt une date, tantôt du texte, et une date impossible", () => {
    const mixed = { ...db, properties: [prop("Date", "date"), prop("Quand", "formula", { expression: 'si(vide([Date]), "À planifier", [Date])' })] };
    expect(groupRows(mixed, mixed.rows, "Quand").map((g) => [g.label, g.rows.length])).toEqual([["janvier 2026", 1], ["février 2026", 2], ["À planifier", 1]]);
    const rows = [row("1", { Date: "2026-01-05" }), row("2", { Date: "20266-03-05" }), row("3", { Date: "2026-13-01" })];
    expect(groupRows({ ...db, rows }, rows, "Date").map((g) => g.label)).toEqual(["2026-13-01", "20266-03-05", "janvier 2026"].sort((a, b) => (a === "janvier 2026" ? -1 : b === "janvier 2026" ? 1 : a.localeCompare(b))));
    expect(() => chartData({ ...db, rows }, rows, { groupBy: "Date", chart: "pie" })).not.toThrow();
  });

  it("place une colonne ou une vue à côté d'une autre", () => {
    const items = [{ id: "a", position: 1 }, { id: "b", position: 2 }, { id: "c", position: 3 }];
    expect(placeBeside(items, "c", "a", false)).toEqual([{ id: "c", position: 0 }]);
    expect(placeBeside(items, "a", "b", true)).toEqual([{ id: "a", position: 2.5 }]);
    expect(placeBeside(items, "a", "b", false)).toEqual([]);
    // Deux voisins à la même position : plus de place entre eux.
    expect(placeBeside([items[0], { id: "b", position: 1 }, items[2]], "c", "b", false).map((x) => x.position)).toEqual([1, 2, 3]);
  });

  it("signale les lignes comptées plusieurs fois", () => {
    expect(chartData(db, db.rows, { groupBy: "Tags" }).overlapping).toBe(true);
    expect(chartData(db, db.rows, { groupBy: "Statut" }).overlapping).toBe(false);
  });

  it("trace une part, et un tour complet", () => {
    expect(slicePath(0, 0.25, 100)).toBe("M0 0L0.000 -100.000A100 100 0 0 1 100.000 0.000Z");
    expect(slicePath(0, 0.75, 100)).toContain("A100 100 0 1 1");
    expect(slicePath(0, 1, 100)).toBe("M0 -100A100 100 0 1 1 0 100A100 100 0 1 1 0 -100Z");
    expect(chartShare(1, 4)).toMatch(/^25\s%$/);
  });
});
