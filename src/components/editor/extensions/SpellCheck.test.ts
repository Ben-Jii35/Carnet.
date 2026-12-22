// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { buildExtensions } from ".";
import { documentWords } from "./SpellCheck";

function words(content: unknown) {
  const ed = new Editor({ extensions: buildExtensions(), content: content as object });
  const doc = ed.state.doc;
  const found = documentWords(doc);
  // Chaque position doit retomber exactement sur son mot.
  for (const w of found) expect(doc.textBetween(w.from, w.to)).toBe(w.word);
  ed.destroy();
  return found.map((w) => w.word);
}
const p = (...content: object[]) => ({ type: "doc", content: [{ type: "paragraph", content }] });
const text = (s: string, mark?: string) => ({ type: "text", text: s, ...(mark ? { marks: [{ type: mark }] } : {}) });

describe("mots à corriger", () => {
  it("garde les apostrophes et les traits d'union", () => {
    expect(words(p(text("L’école, aujourd'hui : arrive-t-il ?")))).toEqual(["L’école", "aujourd'hui", "arrive-t-il"]);
  });

  it("ignore adresses, étiquettes, chiffres, sigles et noms de variables", () => {
    expect(words(p(text("voir https://exemple.fr/xyz moi@exemple.fr notes.txt #projet @lea v2 mp3 API maVariable a fin")))).toEqual(["voir", "fin"]);
  });

  it("recolle un mot dont une partie est en gras et saute le code", () => {
    expect(words(p(text("bon"), text("jour", "bold"), text(" le "), text("npm install", "code"), text(" fini")))).toEqual(["bonjour", "le", "fini"]);
    expect(words({ type: "doc", content: [{ type: "codeBlock", content: [text("const abc")] }, { type: "paragraph", content: [text("après")] }] })).toEqual(["après"]);
  });
});
