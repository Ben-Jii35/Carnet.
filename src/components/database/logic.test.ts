import { describe, expect, it } from "vitest";
import type { Database, PageMeta, Property, Row } from "../../api/types";
import { runFormula } from "./formula";
import { applyView, groupRows, moveKey, orderGroups, periodBounds, scalar, searchRows, toCsv } from "./logic";

const page = (id: string, title: string, position: number): PageMeta => ({
  id, title, position, parentId: "db", kind: "document", icon: null, isFavorite: false, isLocked: false,
  isTemplate: false, coverFile: null, createdAt: 0, updatedAt: 0, trashedAt: null,
});
const prop = (id: string, name: string, type: Property["type"], options = {}): Property => ({
  id, name, type, options, databaseId: "db", position: 0,
});

const status = prop("st", "Statut", "select", { choices: [{ id: "a", name: "À faire", color: "gray" }, { id: "b", name: "Fait", color: "green" }] });
const prix = prop("px", "Prix", "number");
const qte = prop("qt", "Quantité", "number");
const total = prop("tt", "Total", "formula", { expression: 'prop("Prix") * prop("Quantité")' });
const tags = prop("tg", "Tags", "multi_select", { choices: [{ id: "x", name: "urgent", color: "red" }, { id: "y", name: "perso", color: "blue" }] });
const row = (id: string, title: string, pos: number, values: Record<string, unknown>): Row => ({ page: page(id, title, pos), values });

const db: Database = {
  page: { ...page("db", "Base", 0), kind: "database", parentId: null },
  properties: [status, prix, qte, total, tags],
  views: [],
  rows: [
    row("1", "Pommes", 1, { st: "a", px: 2, qt: 3, tg: ["x"] }),
    row("2", "Été", 2, { st: "b", px: 10, qt: 1 }),
    row("3", "abricots", 3, { px: 1.5, qt: 4, tg: ["x", "y"] }),
  ],
};

describe("formules", () => {
  const ctx = (vals: Record<string, unknown>) => (n: string) => (vals[n] ?? null) as never;
  it("calcule avec priorités et fonctions", () => {
    expect(runFormula("1 + 2 * 3", ctx({}))).toEqual({ value: 7 });
    expect(runFormula('if(prop("Fait"), "oui", "non")', ctx({ Fait: true }))).toEqual({ value: "oui" });
    expect(runFormula('concat(upper("a"), "-", round(2.345, 2))', ctx({}))).toEqual({ value: "A-2.35" });
    expect(runFormula('dateBetween("2026-01-10", "2026-01-01", "days")', ctx({}))).toEqual({ value: 9 });
    expect(runFormula("10 / 0", ctx({}))).toEqual({ value: null });
  });
  it("signale les erreurs", () => {
    expect(runFormula("1 +", ctx({}))).toHaveProperty("error");
    expect(runFormula("inconnue(1)", ctx({}))).toHaveProperty("error");
  });
  it("évalue une propriété formule d'une ligne", () => {
    expect(scalar(db, db.rows[0], total)).toBe(6);
  });
});

describe("vues", () => {
  it("filtre et trie", () => {
    const r = applyView(db, { filters: [{ propertyId: "px", op: "gt", value: 1 }], sorts: [{ propertyId: "tt", direction: "desc" }] });
    expect(r.map((x) => x.page.title)).toEqual(["Été", "Pommes", "abricots"]);
    const t = applyView(db, { sorts: [{ propertyId: "title", direction: "asc" }] });
    expect(t.map((x) => x.page.title)).toEqual(["abricots", "Été", "Pommes"]);
  });
  it("filtres texte sans accents, sélection, multi-sélection et vide", () => {
    expect(applyView(db, { filters: [{ propertyId: "title", op: "contains", value: "ete" }] })).toHaveLength(1);
    expect(applyView(db, { filters: [{ propertyId: "st", op: "is", value: "b" }] })).toHaveLength(1);
    expect(applyView(db, { filters: [{ propertyId: "st", op: "empty" }] })).toHaveLength(1);
    expect(applyView(db, { filters: [{ propertyId: "tg", op: "has", value: "x" }] })).toHaveLength(2);
  });
  it("groupe par sélection et multi-sélection", () => {
    const g = groupRows(db, db.rows, "st");
    expect(g.map((x) => [x.label, x.rows.length])).toEqual([["Sans statut", 1], ["À faire", 1], ["Fait", 1]]);
    const m = groupRows(db, db.rows, "tg");
    expect(m.find((x) => x.key === "x")!.rows).toHaveLength(2);
  });
});

describe("ordre des colonnes du kanban", () => {
  it("suit l'ordre choisi, les options inconnues à la fin", () => {
    const g = groupRows(db, db.rows, "st");
    expect(orderGroups(g, undefined).map((x) => x.key)).toEqual(["", "a", "b"]);
    expect(orderGroups(g, ["b", "supprimée", ""]).map((x) => x.key)).toEqual(["b", "", "a"]);
  });
  it("déplace une colonne avant ou après une autre", () => {
    expect(moveKey(["", "a", "b"], "", "b", true)).toEqual(["a", "b", ""]);
    expect(moveKey(["", "a", "b"], "b", "", false)).toEqual(["b", "", "a"]);
    expect(moveKey(["", "a", "b"], "a", "a", true)).toEqual(["", "a", "b"]);
  });
});

describe("toCsv", () => {
  it("exporte les colonnes visibles, séparateur ; et virgule décimale", () => {
    const csv = toCsv(db, [db.rows[2], { ...db.rows[1], page: { ...db.rows[1].page, title: 'Été "chaud"; sec' } }], [status, prix, total, tags]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual(["Nom;Statut;Prix;Total;Tags", "abricots;;1,5;6;urgent, perso", '"Été ""chaud""; sec";Fait;10;10;', ""]);
  });
});

describe("searchRows", () => {
  it("cherche dans le nom et les valeurs, sans accents", () => {
    expect(searchRows(db, db.rows, "ete").map((r) => r.page.title)).toEqual(["Été"]);
    expect(searchRows(db, db.rows, "urgent abri").map((r) => r.page.title)).toEqual(["abricots"]);
    expect(searchRows(db, db.rows, "  ")).toHaveLength(3);
  });
});

describe("filtres de date et « ou »", () => {
  const now = new Date(2026, 11, 23, 15); // un mercredi
  it("les périodes partent d'aujourd'hui, semaine du lundi au dimanche", () => {
    expect(periodBounds("this_week", now)).toEqual(["2026-12-21", "2026-12-27"]);
    expect(periodBounds("next_week", now)).toEqual(["2026-12-28", "2027-01-03"]);
    expect(periodBounds("past", now)).toEqual([null, "2026-12-22"]);
    expect(periodBounds("next_7", now)).toEqual(["2026-12-23", "2026-12-29"]);
    expect(periodBounds("last_7", now)).toEqual(["2026-12-17", "2026-12-23"]);
    expect(periodBounds("next_month", now)).toEqual(["2027-01-01", "2027-01-31"]);
    expect(periodBounds("inconnue", now)).toBeNull();
  });
  const day = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const dated: Database = { ...db, properties: [...db.properties, prop("dt", "Échéance", "date")], rows: [row("1", "Hier", 1, { dt: day(-1), st: "a" }), row("2", "Jour", 2, { dt: day(0) }), row("3", "Sans date", 3, { st: "b" })] };
  const names = (config: object) => applyView(dated, config).map((r) => r.page.title);
  it("filtre par période, les lignes sans date restent dehors", () => {
    expect(names({ filters: [{ propertyId: "dt", op: "within", value: "past" }] })).toEqual(["Hier"]);
    expect(names({ filters: [{ propertyId: "dt", op: "within", value: "future" }] })).toEqual(["Jour"]);
  });
  it("tous les filtres, ou au moins un", () => {
    const filters = [{ propertyId: "dt", op: "within", value: "today" }, { propertyId: "st", op: "is", value: "b" }];
    expect(names({ filters })).toEqual([]);
    expect(names({ filters, match: "any" })).toEqual(["Jour", "Sans date"]);
  });
  it("un filtre incomplet ne compte pas", () => {
    const blank = { propertyId: "title", op: "contains", value: "" };
    expect(names({ filters: [blank, { propertyId: "st", op: "is" }] })).toHaveLength(3);
    expect(names({ filters: [blank, { propertyId: "st", op: "is", value: "b" }], match: "any" })).toEqual(["Sans date"]);
  });
});
