import { describe, expect, it } from "vitest";
import type { CodeDoc } from "../code/model";
import { applyCodeEdits, readCodeEdit, readCodeFiles } from "./codeEdits";
import { parseReply } from "./reply";

const seen: CodeDoc = { files: [{ path: "index.html", content: "un\ndeux\ntrois\nquatre\n" }, { path: "style.css", content: "a {}\n" }] };
const run = (reply: string, doc = seen) => {
  const edits = parseReply(reply).tags.map(readCodeEdit).filter((e) => e !== null);
  const { doc: next, ...res } = applyCodeEdits(doc, seen, edits);
  return { ...res, files: Object.fromEntries(next.files.map((f) => [f.path, f.content])) };
};

describe("modifications d'un dossier de code par l'IA", () => {
  it("remplace, insère et retire des lignes avec les numéros d'origine", () => {
    const r = run(
      '<edit op="lines" file="index.html" from="1">UN</edit><edit op="insert" file="index.html" after="1">\n  <b class="x">1,5</b>\n</edit><edit op="lines" file="index.html" from="3" to="4"></edit><edit op="insert" file="index.html" after="0">zéro</edit>',
    );
    expect(r.files["index.html"]).toBe('zéro\nUN\n  <b class="x">1,5</b>\ndeux\n');
    expect(r).toMatchObject({ applied: 4, skipped: 0 });
  });

  it("garde l'ordre de deux ajouts au même endroit et refuse deux changements qui se chevauchent", () => {
    expect(run('<edit op="insert" file="style.css" after="1">b {}</edit><edit op="insert" file="style.css" after="1">c {}</edit>').files["style.css"]).toBe("a {}\nb {}\nc {}\n");
    expect(run('<edit op="lines" file="index.html" from="1" to="3">x</edit><edit op="lines" file="index.html" from="2" to="4">y</edit>')).toMatchObject({ applied: 1, skipped: 1 });
    expect(run('<edit op="lines" file="index.html" from="4" to="9">x</edit>')).toMatchObject({ applied: 0, skipped: 1 });
  });

  it("crée, remplace, renomme et supprime des fichiers", () => {
    const r = run('<edit op="file" file="js/app.js">\n```js\nlet a = 1;\n```\n</edit><edit op="rename-file" file="style.css" to="css/style.css"></edit><edit op="delete-file" file="index.html"></edit>');
    expect(r.files).toEqual({ "css/style.css": "a {}\n", "js/app.js": "let a = 1;\n" });
    expect(run('<edit op="file" file="../x.js">a</edit><edit op="rename-file" file="style.css" to="index.html"></edit>')).toMatchObject({ applied: 0, skipped: 1 });
  });

  it("n'écrase pas ce que l'utilisateur a écrit pendant la réponse", () => {
    const mine: CodeDoc = { files: [{ path: "index.html", content: "à moi\n" }, seen.files[1]] };
    const r = run('<edit op="file" file="index.html">x</edit><edit op="lines" file="index.html" from="1">x</edit><edit op="delete-file" file="index.html"></edit><edit op="lines" file="style.css" from="1">b {}</edit>', mine);
    expect(r.files).toEqual({ "index.html": "à moi\n", "style.css": "b {}\n" });
    expect(r).toMatchObject({ applied: 1, skipped: 3 });
    expect(r.problems?.[0]).toContain("index.html");
  });

  it("lit les fichiers d'un nouveau dossier, ou une page seule", () => {
    expect(readCodeFiles('<file path="index.html">\n<!doctype html>\n<p>a</p>\n</file>\n<file path="css/a.css">p {}</file><file path="../x">non</file>')).toEqual([
      { path: "index.html", content: "<!doctype html>\n<p>a</p>\n" },
      { path: "css/a.css", content: "p {}\n" },
    ]);
    expect(readCodeFiles("```html\n<!doctype html>\n<p>a</p>\n```")).toEqual([{ path: "index.html", content: "<!doctype html>\n<p>a</p>\n" }]);
    expect(readCodeFiles("désolé")).toEqual([]);
  });
});
