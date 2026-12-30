import { describe, expect, it } from "vitest";
import { axis, drag, fromDay, spanOf, ticks, toDay } from "./timeline";

const span = (a: string, b = a) => ({ start: toDay(a), end: toDay(b) });

describe("chronologie", () => {
  it("compte les jours sans se tromper au changement d'heure", () => {
    expect(toDay("2026-03-30") - toDay("2026-03-28")).toBe(2);
    expect(fromDay(toDay("2026-10-25") + 1)).toBe("2026-10-26");
  });
  it("une fiche sans fin, ou finie avant de commencer, tient sur un jour", () => {
    expect(spanOf("2026-01-05", null)).toEqual(span("2026-01-05"));
    expect(spanOf("2026-01-05", "2026-01-02")).toEqual(span("2026-01-05"));
    expect(spanOf(undefined, "2026-01-02")).toEqual(span("2026-01-02"));
    expect(spanOf("bientôt", undefined)).toBeNull();
  });
  it("glisser déplace, tirer un bord ne retourne jamais la barre", () => {
    const s = span("2026-01-05", "2026-01-08");
    expect(drag(s, "move", -2)).toEqual(span("2026-01-03", "2026-01-06"));
    expect(drag(s, "end", -9)).toEqual(span("2026-01-05"));
    expect(drag(s, "start", 9)).toEqual(span("2026-01-08"));
  });
  it("l'axe couvre tout et aujourd'hui ; une année saisie de travers ne l'étire pas", () => {
    const today = toDay("2026-06-01");
    const a = axis([span("2026-01-05"), span("0206-01-01")], today, "week");
    expect(fromDay(a.start)).toBe("2025-12-15");
    expect(a.end).toBe(today + 21);
  });
  it("graduations : semaines dès le lundi, mois, années", () => {
    const range = span("2025-12-30", "2026-02-02");
    const week = ticks(range, "week");
    expect(week.top.map((x) => x.span)).toEqual([2, 31, 2]);
    expect(week.bottom.slice(0, 2).map((x) => [fromDay(x.day), x.span])).toEqual([["2025-12-30", 6], ["2026-01-05", 7]]);
    expect(ticks(range, "month").top.map((x) => x.date.getUTCFullYear())).toEqual([2025, 2026]);
    expect(ticks(range, "day").bottom).toHaveLength(35);
  });
});
