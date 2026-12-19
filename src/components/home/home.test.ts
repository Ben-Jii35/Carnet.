import { describe, expect, it } from "vitest";
import { greeting, relativeTime } from "./format";

describe("accueil", () => {
  const now = new Date(2026, 11, 19, 15, 0).getTime();
  it("formate les dates relatives", () => {
    expect(relativeTime(now - 20_000, now)).toBe("à l'instant");
    expect(relativeTime(now - 5 * 60_000, now)).toBe("il y a 5 min");
    expect(relativeTime(now - 3 * 3600_000, now)).toBe("il y a 3 h");
    expect(relativeTime(new Date(2026, 11, 18, 22, 0).getTime(), now)).toBe("hier");
    expect(relativeTime(new Date(2026, 11, 2).getTime(), now)).toMatch(/^2 déc/);
  });
  it("salue selon l'heure", () => {
    expect(greeting(new Date(2026, 0, 1, 9))).toBe("Bonjour");
    expect(greeting(new Date(2026, 0, 1, 21))).toBe("Bonsoir");
  });
});
