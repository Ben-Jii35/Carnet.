import { describe, expect, it } from "vitest";
import { addFile, addFiles, addFolder, adoptCase, cleanPath, createProblem, duplicatePath, moveProblem, movePath, normalizeCode, pathProblem, pathsOf, pathTooLong, previewPath, quickFiles, removePath, replaceCode, searchCode, treeRows, type CodeDoc } from "./model";

const doc = (...paths: string[]): CodeDoc => ({ files: paths.map((path) => ({ path, content: "" })) });

describe("dossier de code", () => {
  it("remet un chemin en forme, ou le refuse", () => {
    expect(cleanPath(" css\\style.css ")).toBe("css/style.css");
    expect(cleanPath("./a//b.js")).toBe("a/b.js");
    expect(cleanPath(".env")).toBe(".env");
    for (const bad of ["", "/", "../a", "a/../b", "a?.js", "C:/a", "a."]) expect(cleanPath(bad), bad).toBeNull();
  });

  it("refuse un nom déjà pris, sans tenir compte des majuscules, et un fichier qui serait aussi un dossier", () => {
    const d = doc("index.html", "css/a.css");
    expect(pathProblem(d, "INDEX.html")).toContain("existe déjà");
    expect(pathProblem(d, "INDEX.html", "index.html")).toBeNull();
    expect(pathProblem(d, "css")).toContain("existe déjà");
    expect(pathProblem(d, "index.html/a.js")).toContain("existe déjà");
    expect(pathProblem(d, "css/b.css")).toBeNull();
    expect(pathProblem(d, "a:b")).toContain("valable");
  });

  it("montre la page ouverte, sinon l'entrée du dossier", () => {
    expect(previewPath(doc("a.css", "b.html", "index.html"), "a.css")).toBe("index.html");
    expect(previewPath(doc("a.css", "b.html", "index.html"), "b.html")).toBe("b.html");
    expect(previewPath(doc("a.css", "b.html"), null)).toBe("b.html");
    expect(previewPath(doc("a.css"), "a.css")).toBeNull();
  });

  it("range les dossiers d'abord et replie ceux qui le sont", () => {
    const d = doc("index.html", "js/app.js", "js/lib/x.js", "a.css");
    expect(treeRows(pathsOf(d), new Set()).map((r) => `${"-".repeat(r.depth)}${r.name}`)).toEqual(["js", "-lib", "--x.js", "-app.js", "a.css", "index.html"]);
    expect(treeRows(pathsOf(d), new Set(["js"])).map((r) => r.name)).toEqual(["js", "a.css", "index.html"]);
  });

  it("lit un contenu abîmé sans planter", () => {
    expect(normalizeCode(null)).toEqual({ files: [] });
    expect(normalizeCode({ files: [{ path: "a" }, null, { path: "b", content: "x" }] })).toEqual({ files: [{ path: "b", content: "x" }] });
  });

  const names = (d: CodeDoc) => [...d.files.map((f) => f.path), ...(d.folders ?? []).map((f) => `${f}/`)].sort();

  it("garde les dossiers vides, et seulement eux", () => {
    const d = addFolder(doc("a.js"), "img");
    expect(names(d)).toEqual(["a.js", "img/"]);
    expect(names(addFolder(d, "img/icônes"))).toEqual(["a.js", "img/icônes/"]);
    expect(names(addFile(d, "img/a.svg"))).toEqual(["a.js", "img/a.svg"]);
    expect(treeRows(pathsOf(addFolder(d, "img/icônes")), new Set()).map((r) => [r.path, r.folder])).toEqual([["img", true], ["img/icônes", true], ["a.js", false]]);
    // Vidé, un dossier reste ; supprimé, il part avec son contenu.
    expect(names(removePath(doc("css/a.css", "b.js"), "css/a.css"))).toEqual(["b.js", "css/"]);
    expect(names(removePath(doc("css/a.css", "css/x/b.css", "b.js"), "css"))).toEqual(["b.js"]);
    expect(normalizeCode({ files: [], folders: ["ok", "../non", 3] }).folders).toEqual(["ok"]);
  });

  it("déplace et renomme un fichier ou tout un dossier", () => {
    const d = { ...doc("index.html", "css/a.css", "css/x/b.css"), folders: ["css/vide"] };
    const { doc: next, renames } = movePath(d, "css", "styles/v1");
    expect(names(next)).toEqual(["index.html", "styles/v1/a.css", "styles/v1/vide/", "styles/v1/x/b.css"]);
    expect([...renames]).toEqual([["css/a.css", "styles/v1/a.css"], ["css/x/b.css", "styles/v1/x/b.css"]]);
    expect(names(movePath(doc("css/a.css"), "css/a.css", "a.css").doc)).toEqual(["a.css", "css/"]);
    expect(moveProblem(d, "css", "css/x/css")).toContain("lui-même");
    expect(moveProblem(d, "css/a.css", "css/x")).toContain("existe déjà");
    expect(moveProblem(d, "css/a.css", "CSS/A.css")).toBeNull();
    expect(moveProblem(d, "css", "index.html")).toContain("existe déjà");
    expect(moveProblem(d, "css", "a:b")).toContain("valable");
    expect(createProblem(d, "css/vide")).toContain("existe déjà");
    expect(createProblem(d, "index.html/a")).toContain("existe déjà");
    expect(createProblem(d, "js/app.js")).toBeNull();
  });

  it("« CSS » rejoint le dossier « css » : ce serait le même sur le disque", () => {
    const d = doc("css/a.css", "js/lib/x.js");
    expect(adoptCase(d, "CSS/b.css")).toBe("css/b.css");
    expect(adoptCase(d, "JS/Lib/y.js")).toBe("js/lib/y.js");
    expect(names(addFile(d, "CSS/b.css"))).toEqual(["css/a.css", "css/b.css", "js/lib/x.js"]);
    expect(names(movePath(d, "js/lib/x.js", "CSS/x.js").doc)).toEqual(["css/a.css", "css/x.js", "js/lib/"]);
    // Changer la casse du dossier lui-même reste possible.
    expect(names(movePath(d, "css", "CSS").doc)).toEqual(["CSS/a.css", "js/lib/x.js"]);
  });

  it("repère un chemin que le coffre refuserait", () => {
    const long = `a/${"x".repeat(232)}`;
    expect(pathTooLong(doc(long))).toBe(false);
    expect(pathTooLong(movePath(doc(long), "a", "composants").doc)).toBe(true);
  });

  it("duplique à côté, sans écraser une copie", () => {
    const first = duplicatePath(doc("css/a.css"), "css/a.css");
    expect(first.copy).toBe("css/a copie.css");
    expect(duplicatePath(first.doc, "css/a.css").copy).toBe("css/a copie 2.css");
    expect(names(duplicatePath(doc("css/a.css", "css/x/b.css"), "css").doc)).toEqual(["css copie/a.css", "css copie/x/b.css", "css/a.css", "css/x/b.css"]);
    expect(duplicatePath(doc(".env"), ".env").copy).toBe(".env copie");
  });

  it("cherche et remplace dans tous les fichiers, texte pris au pied de la lettre", () => {
    const d: CodeDoc = { files: [{ path: "b.js", content: "a.b(1)\nA.B(1) a.b(1)" }, { path: "a.js", content: "axb" }, { path: "i.png", content: "a.b", base64: true }] };
    const r = searchCode(d, "a.b(");
    expect(r).toMatchObject({ total: 3, more: false });
    expect(r.files[0].matches.map((m) => [m.line, m.from, m.to])).toEqual([[1, 0, 4], [2, 0, 4], [2, 7, 11]]);
    expect(searchCode(d, "a.b(", { matchCase: true }).total).toBe(2);
    expect(searchCode(d, "").total).toBe(0);
    const { doc: next, count } = replaceCode(d, "a.b(", "$&(", { matchCase: true });
    expect([count, next.files[0].content, next.files[2].content]).toEqual([2, "$&(1)\nA.B(1) $&(1)", "a.b"]);
    const many: CodeDoc = { files: [{ path: "a", content: "x".repeat(5000) }] };
    expect(searchCode(many, "x")).toMatchObject({ total: 1000, more: true });
  });

  it("trouve un fichier avec quelques lettres", () => {
    const all = ["index.html", "js/script.js", "css/style.css", "js/lib/scroll.js"];
    expect(quickFiles(all, "sc").slice(0, 2)).toEqual(["js/script.js", "js/lib/scroll.js"]);
    expect(quickFiles(all, "cssst")[0]).toBe("css/style.css");
    expect(quickFiles(all, "zzz")).toEqual([]);
    expect(quickFiles(all, "")).toHaveLength(4);
  });

  it("ajoute des fichiers : texte, image, dossier avec son nom mais sans node_modules", async () => {
    const file = (name: string, content: BlobPart, rel = "") => Object.defineProperty(new File([content], name), "webkitRelativePath", { value: rel });
    const out = await addFiles(doc(), [file("index.html", "a\r\nb\rc", "site/index.html"), file("p.png", new Uint8Array([137, 80]), "site/img/p.png"), file("x.js", "", "site/node_modules/x.js")]);
    expect(out.added).toEqual(["index.html", "img/p.png"]);
    expect(out.doc.files).toEqual([{ path: "index.html", content: "a\nb\nc" }, { path: "img/p.png", content: "iVA=", base64: true }]);
    // À côté d'autres fichiers, le dossier ajouté reste un dossier ; on peut aussi viser un sous-dossier.
    expect((await addFiles(doc("index.html"), [file("a.js", "", "site/a.js")])).added).toEqual(["site/a.js"]);
    expect((await addFiles(doc("index.html"), [file("a.js", "")], "js")).added).toEqual(["js/a.js"]);
    // Vieille page en Windows-1252 : les accents restent.
    expect((await addFiles(doc(), [file("vieux.html", new Uint8Array([0xe9, 0x74, 0xe9]))])).doc.files[0].content).toBe("été");
    // Remplacer un gros fichier ne compte pas deux fois.
    const heavy: CodeDoc = { files: [{ path: "a.txt", content: "x".repeat(6_000_000) }] };
    expect((await addFiles(heavy, [file("a.txt", "y".repeat(6_000_000))])).added).toEqual(["a.txt"]);
    // « css » ne peut pas être un fichier et un dossier.
    expect((await addFiles(doc("css/a.css"), [file("css", "x")])).problem).toContain("existe déjà");
    const big = Object.defineProperty(file("a.txt", ""), "size", { value: 20 * 1024 * 1024 });
    expect((await addFiles(doc("index.html"), [big])).problem).toContain("10 Mo");
  });
});
