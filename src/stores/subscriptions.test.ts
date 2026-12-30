// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Calendar } from "../api/types";
import { staleCalendars } from "./subscriptions";

const HOUR = 3600_000;
const NOW = 100 * HOUR;
const cal = (id: string, refreshedAt: number | null, source = "subscription") => ({ id, refreshedAt, source }) as unknown as Calendar;

describe("agendas abonnés", () => {
  it("relit ceux qui datent de plus d'une heure, jamais les calendriers locaux", () => {
    const list = [cal("vieux", NOW - 2 * HOUR), cal("frais", NOW - HOUR / 2), cal("neuf", null), cal("local", null, "local")];
    expect(staleCalendars(list, NOW, new Map()).map((c) => c.id)).toEqual(["vieux", "neuf"]);
  });
  it("laisse souffler une adresse injoignable", () => {
    const list = [cal("a", NOW - 2 * HOUR)];
    expect(staleCalendars(list, NOW, new Map([["a", NOW - 60_000]]))).toEqual([]);
    expect(staleCalendars(list, NOW, new Map([["a", NOW - 6 * 60_000]]))).toHaveLength(1);
  });
});
