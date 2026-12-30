import { describe, expect, it } from "vitest";
import type { Property } from "../../api/types";
import { clipboardCells, planPaste, rowByTitle } from "./paste";

const prop = (id: string, type: Property["type"], options: Property["options"] = {}) => ({ id, databaseId: "db", name: id, type, options, position: 0 }) as Property;
const price = prop("prix", "number");
const status = prop("statut", "select", { choices: [{ id: "c1", name: "À faire", color: "gray" }] });
const day = prop("date", "date");
const total = prop("total", "formula");
const none = () => null;

describe("collage depuis un tableur", () => {
  it("reconnaît des cellules, pas un simple texte", () => {
    expect(clipboardCells("Bonjour")).toBeNull();
    expect(clipboardCells("Bonjour\r\n")).toBeNull();
    expect(clipboardCells("A\t1\r\nB\t2\r\n")).toEqual([["A", "1"], ["B", "2"]]);
    // Une seule cellule sur deux lignes.
    expect(clipboardCells('"un\ndeux"\r\n')).toBeNull();
  });

  it("remplit les lignes existantes puis en crée", () => {
    const plan = planPaste([null, price, day], ["r1", "r2"], { row: 1, column: 0 }, [["Pomme", "1 234,50 €", "31/12/2026"], ["Poire", "12 %", ""]], none);
    expect(plan.titles).toEqual({ r2: "Pomme" });
    expect(plan.values).toEqual({ prix: { r2: 1234.5 }, date: { r2: "2026-12-31" } });
    expect(plan.rows).toEqual([{ title: "Poire", values: { prix: 0.12 } }]);
    expect(plan).toMatchObject({ filled: 6, skipped: 0 });
  });

  it("ajoute les choix inconnus une seule fois, retrouve les autres sans accents", () => {
    const plan = planPaste([status], ["r1", "r2", "r3"], { row: 0, column: 0 }, [["a faire"], ["Urgent"], ["urgent"]], none);
    const added = plan.properties[0].options.choices![1];
    expect(added.name).toBe("Urgent");
    expect(plan.values.statut).toEqual({ r1: "c1", r2: added.id, r3: added.id });
  });

  it("saute ce qui ne convient pas sans l'effacer, et les colonnes calculées", () => {
    const plan = planPaste([price, total, day], ["r1"], { row: 0, column: 0 }, [["beaucoup", "9", "bientôt", "en trop"]], none);
    expect(plan.values).toEqual({});
    expect(plan).toMatchObject({ filled: 0, skipped: 2, properties: [] });
  });

  it("une cellule vide vide la sienne, mais jamais un nom", () => {
    const plan = planPaste([null, price], ["r1"], { row: 0, column: 0 }, [["", ""]], none);
    expect(plan.titles).toEqual({});
    expect(plan.values).toEqual({ prix: { r1: null } });
  });

  it("relie une fiche par son nom", () => {
    const find = rowByTitle([{ id: "x", parentId: "clients", title: "Société Dupré", trashedAt: null }, { id: "y", parentId: "clients", title: "Jeté", trashedAt: 1 }]);
    const plan = planPaste([prop("client", "relation", { databaseId: "clients" })], ["r1", "r2"], { row: 0, column: 0 }, [["societe dupre"], ["Jeté"]], find);
    expect(plan.values).toEqual({ client: { r1: ["x"] } });
    expect(plan.skipped).toBe(1);
  });
});
