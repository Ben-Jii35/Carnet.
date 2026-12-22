import { describe, expect, it } from "vitest";
import { ICON_GROUPS, searchIcons } from "./iconGroups";
import { formatPageIcon, iconText, parsePageIcon } from "./iconValue";
import { isSingleEmoji, searchEmojis } from "./emojis";

describe("icône de page", () => {
  it("distingue emoji, icône au trait et valeur inconnue", () => {
    expect(parsePageIcon("📚")).toEqual({ emoji: "📚" });
    expect(parsePageIcon(formatPageIcon("rocket", "#d9730d"))).toEqual({ name: "rocket", color: "#d9730d" });
    expect(parsePageIcon(formatPageIcon("rocket", null))).toEqual({ name: "rocket", color: null });
    expect(parsePageIcon("icon:nexistepas")).toBeNull();
    expect(iconText("📚")).toBe("📚 ");
    expect(iconText("icon:rocket")).toBe("");
  });
  it("cherche une icône sans accents, et chacune n'est proposée qu'une fois", () => {
    expect(searchIcons("vélo")).toContain("bike");
    expect(searchIcons("")).toEqual([]);
    const all = ICON_GROUPS.flatMap((g) => g.items.map(([i]) => i));
    expect(new Set(all).size).toBe(all.length);
    // Le cœur Rust n'accepte que des lettres et des chiffres.
    for (const i of all) expect(i).toMatch(/^[A-Za-z0-9]{1,40}$/);
  });
});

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
