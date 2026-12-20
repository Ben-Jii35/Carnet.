import { describe, expect, it } from "vitest";
import { isSingleEmoji, searchEmojis } from "./emojis";

describe("emojis", () => {
  it("cherche par mot-clé français sans accents", () => {
    expect(searchEmojis("voyage")).toContain("✈️");
    expect(searchEmojis("idée")).toContain("💡");
    expect(searchEmojis("")).toEqual([]);
  });
  it("reconnaît un emoji collé", () => {
    expect(isSingleEmoji("🦊")).toBe(true);
    expect(isSingleEmoji("👨‍👩‍👧")).toBe(true);
    expect(isSingleEmoji("abc")).toBe(false);
    expect(isSingleEmoji("🦊🦊")).toBe(false);
  });
});
