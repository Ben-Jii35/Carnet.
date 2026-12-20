import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { hiddenRanges } from "./HeadingFold";

const schema = getSchema([StarterKit]);
const h = (level: number, t: string) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text: t }] });
const p = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });

describe("replier une section", () => {
  it("masque jusqu'au titre de même niveau", () => {
    const doc = schema.nodeFromJSON({ type: "doc", content: [h(2, "A"), p("a1"), h(3, "A.1"), p("a2"), h(2, "B"), p("b")] });
    const texts = (folded: number[]) =>
      hiddenRanges(doc, new Set(folded)).map((r) => doc.nodeAt(r.from)?.textContent);
    expect(texts([0])).toEqual(["a1", "A.1", "a2"]);
    let posA1 = 0;
    doc.forEach((n, o) => n.textContent === "A.1" && (posA1 = o));
    expect(texts([posA1])).toEqual(["a2"]);
    expect(texts([])).toEqual([]);
  });
});
