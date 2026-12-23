import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database, PageMeta, Property } from "../../api/types";

const page = (id: string, title: string, extra: Partial<PageMeta> = {}) => ({ id, title, kind: "document", parentId: "db", isLocked: false, trashedAt: null, position: 0, ...extra }) as PageMeta;
let db: Database;
let seq = 0;
// Coffre en mémoire : assez pour vérifier que tout se fait, se défait et se refait.
const api = {
  dbGet: async () => structuredClone({ ...db, rows: db.rows.filter((r) => r.page.trashedAt === null) }),
  dbAddProperty: async (databaseId: string, name: string, type: string, options: object) => {
    const p = { id: `p${++seq}`, databaseId, name, type, options, position: seq } as Property;
    db.properties.push(structuredClone(p));
    return p;
  },
  dbUpdateProperty: async (id: string, name: string, type: string, options: object) => {
    const p = db.properties.find((x) => x.id === id)!;
    if (p.type !== type) db.rows.forEach((r) => delete r.values[id]);
    Object.assign(p, structuredClone({ name, type, options }));
  },
  dbDeleteProperty: async (id: string) => {
    db.properties = db.properties.filter((p) => p.id !== id);
    db.rows.forEach((r) => delete r.values[id]);
  },
  dbRestoreProperty: async (p: Property, values: Record<string, unknown>) => {
    db.properties = [...db.properties.filter((x) => x.id !== p.id), structuredClone(p)].sort((a, b) => a.position - b.position);
    db.rows.forEach((r) => (values[r.page.id] === undefined ? delete r.values[p.id] : (r.values[p.id] = values[r.page.id])));
  },
  dbAddRow: async (_: string, title: string, values: Record<string, unknown>) => {
    const row = { page: page(`r${++seq}`, title), values };
    db.rows.push(structuredClone(row));
    return row;
  },
  dbSetValues: async (id: string, values: Record<string, unknown>) => {
    for (const r of db.rows) if (r.page.id in values) values[r.page.id] === null ? delete r.values[id] : (r.values[id] = values[r.page.id]);
  },
  dbAddView: async (databaseId: string, name: string, type: string, config: object) => {
    const v = { id: `v${++seq}`, databaseId, name, type, config, position: seq } as Database["views"][number];
    db.views.push(structuredClone(v));
    return v;
  },
  dbUpdateView: async (id: string, name: string, type: string, config: object) => void Object.assign(db.views.find((v) => v.id === id)!, structuredClone({ name, type, config })),
  dbDeleteView: async (id: string) => void (db.views = db.views.filter((v) => v.id !== id)),
  dbRestoreView: async (v: Database["views"][number]) => void db.views.push(structuredClone(v)),
  pageTrash: async (id: string) => void (db.rows.find((r) => r.page.id === id)!.page.trashedAt = 1),
  pageRestore: async (id: string) => void (db.rows.find((r) => r.page.id === id)!.page.trashedAt = null),
  pageRename: async (id: string, title: string) => void (db.rows.find((r) => r.page.id === id)!.page.title = title),
};
vi.mock("../../api", () => ({ api, errorMessage: String }));
const { applyDatabaseEdits, databaseContent, readDatabaseEdit } = await import("./databaseEdits");
const { parseReply, readJson } = await import("./reply");

const run = async (reply: string, seen?: Database, pages: PageMeta[] = []) => {
  const edits = parseReply(reply).tags.map(readDatabaseEdit).filter((e) => e !== null);
  return applyDatabaseEdits(seen ?? (await api.dbGet()), edits, pages);
};
const prop = (name: string) => db.properties.find((p) => p.name === name)!;
/** Lignes lisibles : titre, puis valeurs par nom de colonne. */
const rows = () =>
  db.rows
    .filter((r) => r.page.trashedAt === null)
    .map((r) => [r.page.title, Object.fromEntries(db.properties.filter((p) => r.values[p.id] !== undefined).map((p) => [p.name, p.options.choices?.find((c) => c.id === r.values[p.id])?.name ?? r.values[p.id]]))]);
const snapshot = () => JSON.stringify([db.properties, db.views, rows()]);

beforeEach(() => {
  const p = (id: string, name: string, type: string, options = {}, position = 0) => ({ id, databaseId: "db", name, type, options, position });
  db = {
    page: page("db", "Budget", { kind: "database", parentId: null }),
    properties: [
      p("prix", "Prix", "number", {}, -3),
      p("statut", "Statut", "select", { choices: [{ id: "c1", name: "À faire", color: "gray" }, { id: "c2", name: "Terminé", color: "green" }] }, -2),
      p("double", "Double", "formula", { expression: "[Prix] * 2" }, -1),
    ],
    views: [{ id: "v", databaseId: "db", name: "Tableau", type: "table", config: {}, position: 0 }],
    rows: [
      { page: page("r-a", "Train"), values: { prix: 120, statut: "c1" } },
      { page: page("r-b", "Secret", { isLocked: true }), values: {} },
      { page: page("r-c", "Hôtel"), values: { prix: 80 } },
    ],
  } as unknown as Database;
});

describe("base modifiée par l'IA", () => {
  it("lignes : ajoute, modifie, supprime, et tout s'annule d'un coup", async () => {
    const before = snapshot();
    const r = await run(
      '<edit op="add-row">[{"title":"Avion","prix":"1 250,50 €","Statut":"En attente"}]</edit><edit op="row" row="1,3">{"Statut":"terminé"}</edit><edit op="row" row="1">{"title":"TGV","Prix":null}</edit><edit op="delete-row" row="3"/>',
    );
    expect(r).toMatchObject({ applied: 5, skipped: 0, problems: [] });
    expect(rows()).toEqual([["TGV", { Statut: "Terminé" }], ["Secret", {}], ["Avion", { Prix: 1250.5, Statut: "En attente" }]]);
    const after = snapshot();
    await r.change!.undo();
    expect(snapshot()).toBe(before);
    await r.change!.redo();
    expect(snapshot()).toBe(after);
  });
  it("ne touche ni une fiche verrouillée, ni une cellule changée entre-temps, ni une formule", async () => {
    const seen = await api.dbGet();
    db.rows[0].values.prix = 99;
    const r = await run('<edit op="row" row="2">{"Prix":1}</edit><edit op="row" row="1">{"Prix":5}</edit><edit op="row" row="3">{"Double":5}</edit><edit op="row" row="3">{"Prix":"cher"}</edit><edit op="row" row="3">{"Ville":"Nice"}</edit>', seen);
    expect(r).toMatchObject({ applied: 0, skipped: 5, change: null });
    expect(r.problems).toEqual(["Ligne introuvable ou verrouillée", "« Double » est calculée : elle ne se remplit pas", "Valeur illisible pour « Prix » : cher", "Colonne inconnue : Ville"]);
    expect(rows()[0]).toEqual(["Train", { Prix: 99, Statut: "À faire" }]);
  });
  it("colonnes : renommer suit dans les formules, changer de type convertit, formule vérifiée", async () => {
    const before = snapshot();
    const r = await run(
      '<edit op="column" name="Prix">{"name":"Coût","format":"euro"}</edit><edit op="add-column">{"name":"TTC","type":"formula","formula":"arrondi([Coût] * 1.2, 2)"}</edit><edit op="add-column">{"name":"Faux","type":"formula","formula":"[Inconnu] + 1"}</edit><edit op="column" name="Statut">{"choices":["Annulé"],"renameChoices":{"À faire":"Prévu"}}</edit><edit op="column" name="Coût">{"type":"text"}</edit>',
    );
    expect(r).toMatchObject({ applied: 4, skipped: 1, problems: ["Propriété inconnue : Inconnu"] });
    expect(prop("Double").options.expression).toBe("[Coût] * 2");
    expect(prop("Statut").options.choices!.map((c) => c.name)).toEqual(["Prévu", "Terminé", "Annulé"]);
    expect(rows()[0]).toEqual(["Train", { Coût: "120", Statut: "Prévu" }]);
    await r.change!.undo();
    expect(snapshot()).toBe(before);
  });
  it("vues : filtres, tris et totaux par nom de colonne", async () => {
    const r = await run(
      '<edit op="add-view">{"type":"board","name":"Suivi"}</edit><edit op="view" name="tableau">{"filters":[{"column":"Statut","op":"is","value":"à faire"},{"column":"Prix","op":"gt","value":50}],"sorts":[{"column":"title","direction":"desc"}],"totals":{"Prix":"sum"}}</edit><edit op="view" name="Tableau">{"filters":[{"column":"Prix","op":"contains","value":"x"}]}</edit>',
    );
    expect(r).toMatchObject({ applied: 2, skipped: 1 });
    expect(db.views[1]).toMatchObject({ type: "board", config: { groupBy: "statut" } });
    expect(db.views[0].config).toEqual({
      filters: [{ propertyId: "statut", op: "is", value: "c1" }, { propertyId: "prix", op: "gt", value: "50" }],
      sorts: [{ propertyId: "title", direction: "desc" }],
      totals: { prix: "sum" },
    });
  });
  it("relation : relie par titre, dans la base liée seulement", async () => {
    const clients = [page("base2", "Clients", { kind: "database", parentId: null }), page("k1", "Durand", { parentId: "base2" }), page("x", "Dupont", { parentId: null })];
    const r = await run('<edit op="add-column">{"name":"Client","type":"relation","database":"clients"}</edit><edit op="row" row="1">{"Client":["Durand"]}</edit><edit op="row" row="3">{"Client":"Dupont"}</edit>', undefined, clients);
    expect(r).toMatchObject({ applied: 2, skipped: 1 });
    expect(db.rows[0].values[prop("Client").id]).toEqual(["k1"]);
  });
  it("contenu d'une base à créer", () => {
    const edits = databaseContent(readJson('{"columns":[{"name":"Prix","type":"number"}],"rows":[{"title":"Train","Prix":12},],"views":[]}'));
    expect(edits).toEqual([{ op: "add-column", fields: { name: "Prix", type: "number" } }, { op: "add-row", rows: [{ title: "Train", Prix: 12 }] }]);
    expect(databaseContent(readJson("pas du JSON"))).toBeNull();
  });
});
