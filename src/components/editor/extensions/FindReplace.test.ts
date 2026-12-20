import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import StarterKit from "@tiptap/starter-kit";
import { findMatches } from "./FindReplace";

const schema = getSchema([StarterKit]);
const doc = schema.nodeFromJSON({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Le chat dort. " }, { type: "text", marks: [{ type: "bold" }], text: "Chat" }, { type: "text", text: "on !" }] },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Un autre chat" }] },
  ],
});

describe("rechercher dans la page", () => {
  it("trouve les occurrences, y compris à cheval sur deux marques", () => {
    const m = findMatches(doc, "chat");
    expect(m).toHaveLength(3);
    expect(doc.textBetween(m[0].from, m[0].to)).toBe("chat");
    expect(doc.textBetween(m[1].from, m[1].to)).toBe("Chat");
    expect(findMatches(doc, "chaton")).toHaveLength(1);
  });
  it("respecte la casse si demandé et échappe les caractères spéciaux", () => {
    expect(findMatches(doc, "Chat", true)).toHaveLength(1);
    expect(findMatches(doc, ".")).toHaveLength(1);
    expect(findMatches(doc, "")).toEqual([]);
  });
  it("ignore les accents sans « Respecter la casse »", () => {
    const d = schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Un café, deux cafes" }] }] });
    const m = findMatches(d, "cafe");
    expect(m).toHaveLength(2);
    expect(d.textBetween(m[0].from, m[0].to)).toBe("café");
    expect(findMatches(d, "café")).toHaveLength(2);
    expect(findMatches(d, "cafe", true)).toHaveLength(1);
  });
});
