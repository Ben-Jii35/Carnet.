// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readChoice, rowOccurrence } from "./dbDates";

describe("dates des bases dans le calendrier", () => {
  it("coupé tant que rien n'est choisi, ou si le réglage est illisible", () => {
    expect(readChoice(null)).toEqual({ on: false, hidden: [] });
    expect(readChoice("{oups")).toEqual({ on: false, hidden: [] });
    expect(readChoice('{"on":true,"hidden":["a",3]}')).toEqual({ on: true, hidden: ["a"] });
  });
  it("une date devient une journée entière, dont la fin est exclue", () => {
    const o = rowOccurrence({ pageId: "p", title: " ", databaseId: "d", databaseTitle: "Projets", propertyId: "c", propertyName: "Échéance", date: "2026-12-31" });
    expect(o).toMatchObject({ title: "Sans titre", location: "Projets · Échéance", start: "2026-12-31", end: "2027-01-01", allDay: true, row: { databaseId: "d", propertyId: "c" } });
  });
});
