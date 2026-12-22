import { describe, expect, it } from "vitest";
import { isLong, lanesOn, layoutBars } from "./bars";
import { addDays, parseLocal } from "./dates";

const ev = (name: string, start: string, end: string) => ({ name, start: parseLocal(start), end: parseLocal(end), allDay: start.length === 10 });
const week = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(parseLocal(monday), i));

describe("barres de plusieurs jours", () => {
  it("seulement les événements vraiment longs", () => {
    expect(isLong(ev("un jour", "2026-12-22", "2026-12-23"))).toBe(false);
    expect(isLong(ev("deux jours", "2026-12-22", "2026-12-24"))).toBe(true);
    expect(isLong(ev("soirée", "2026-12-22T21:00:00", "2026-12-23T02:00:00"))).toBe(false);
    expect(isLong(ev("trajet", "2026-12-22T21:00:00", "2026-12-23T21:00:00"))).toBe(true);
  });
  it("coupe la barre à la fin de la semaine et la reprend", () => {
    const trip = [ev("Vacances", "2026-12-25", "2026-12-30")];
    expect(layoutBars(trip, week("2026-12-21"))).toMatchObject([{ lane: 0, from: 4, span: 3, starts: true, ends: false }]);
    expect(layoutBars(trip, week("2026-12-28"))).toMatchObject([{ lane: 0, from: 0, span: 2, starts: false, ends: true }]);
    expect(layoutBars(trip, week("2027-01-04"))).toEqual([]);
  });
  it("deux barres qui se croisent sont sur deux lignes, une ligne libérée resert", () => {
    const bars = layoutBars([ev("a", "2026-12-21", "2026-12-24"), ev("b", "2026-12-22", "2026-12-26"), ev("c", "2026-12-24", "2026-12-27")], week("2026-12-21"));
    expect(bars.map((b) => [b.item.name, b.lane])).toEqual([["a", 0], ["b", 1], ["c", 0]]);
    expect([0, 1, 5, 6].map((d) => lanesOn(bars, d))).toEqual([1, 2, 1, 0]);
  });
});
