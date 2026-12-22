import { describe, expect, it, vi } from "vitest";

vi.mock("../api", () => ({ api: {} }));
import { checkDue } from "./updates";

describe("mises à jour", () => {
  const now = Date.now();
  const hour = 3_600_000;
  it("au lancement, puis une fois par jour", () => {
    expect(checkDue(0, now)).toBe(true);
    expect(checkDue(now - hour, now)).toBe(false);
    expect(checkDue(now - 24 * hour, now)).toBe(true);
    // Horloge reculée.
    expect(checkDue(now + hour, now)).toBe(true);
  });
});
