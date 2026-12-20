import { describe, expect, it } from "vitest";
import { dateSuggestions, relativeName } from "./dateQuery";

// Dimanche 20 décembre 2026
const now = new Date(2026, 11, 20, 10);
const iso = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const s = (q: string) => dateSuggestions(q, now).map(iso);

describe("dateSuggestions", () => {
  it("mots relatifs et préfixes", () => {
    expect(s("demain")).toEqual(["2026-12-21"]);
    expect(s("dem")).toEqual(["2026-12-21"]);
    expect(s("auj")).toEqual(["2026-12-20"]);
    expect(s("hier")).toEqual(["2026-12-19"]);
    expect(s("Après-demain")).toEqual(["2026-12-22"]);
  });
  it("jours de la semaine", () => {
    expect(s("lundi")).toEqual(["2026-12-21"]);
    expect(s("dimanche")).toEqual(["2026-12-27"]);
    expect(s("vendredi dernier")).toEqual(["2026-12-18"]);
    expect(s("ma")).toEqual(["2026-12-22"]);
  });
  it("dates explicites", () => {
    expect(s("25 déc")).toEqual(["2026-12-25"]);
    expect(s("3 janvier")).toEqual(["2027-1-3"]);
    expect(s("14/07")).toEqual(["2027-7-14"]);
    expect(s("1/2/2025")).toEqual(["2025-2-1"]);
    expect(s("2026-12-31")).toEqual(["2026-12-31"]);
    expect(s("dans 3 jours")).toEqual(["2026-12-23"]);
    expect(s("dans 2 semaines")).toEqual(["2027-1-3"]);
  });
  it("ignore ce qui n'est pas une date", () => {
    expect(s("Roadmap")).toEqual([]);
    expect(s("31/02")).toEqual([]);
    expect(s("d")).toEqual([]);
  });
  it("noms relatifs", () => {
    expect(relativeName(new Date(2026, 11, 21), now)).toBe("Demain");
    expect(relativeName(new Date(2026, 11, 25), now)).toBeNull();
  });
});
