// Modifications d'un dossier de code demandées par l'IA. Les lignes sont numérotées dans chaque
// fichier à partir de 1, comme dans `code.rs`, toujours d'après le dossier envoyé au modèle.
import { adoptCase, clashes, cleanPath, findFile, isInside, normalizeCode, pathProblem, type CodeDoc, type CodeFile } from "../code/model";
import { t } from "../../i18n";
import { readNumbers, unfence, type ApplyResult, type Tag } from "./reply";

export type CodeEdit =
  | { op: "lines"; file: string; from: number; to: number; lines: string[] }
  | { op: "file"; file: string; content: string }
  | { op: "rename"; file: string; to: string }
  | { op: "delete"; file: string };

/** Code écrit entre deux balises : le retour à la ligne qui suit la balise n'en fait pas partie. */
const code = (body: string) => unfence(body).replace(/^[ \t]*\r?\n/, "").replace(/\r\n/g, "\n").replace(/\n[ \t]*$/, "");

const one = (s: string | undefined) => {
  const n = readNumbers(s);
  return n?.length === 1 ? n[0] : null;
};

export function readCodeEdit({ attrs: a, body }: Tag): CodeEdit | null {
  const file = cleanPath(a.file ?? "");
  if (!file) return null;
  const text = code(body);
  switch (a.op) {
    case "lines": {
      const from = one(a.from);
      const to = a.to === undefined ? from : one(a.to);
      return from && to && to >= from ? { op: "lines", file, from, to, lines: text ? text.split("\n") : [] } : null;
    }
    case "insert": {
      const after = a.after === "0" ? 0 : one(a.after);
      return after !== null && text ? { op: "lines", file, from: after + 1, to: after, lines: text.split("\n") } : null;
    }
    case "file":
      return { op: "file", file, content: `${text}\n` };
    case "rename-file": {
      const to = cleanPath(a.to ?? "");
      return to ? { op: "rename", file, to } : null;
    }
    case "delete-file":
      return { op: "delete", file };
    default:
      return null;
  }
}

/** Fichiers d'un nouveau dossier : des balises `<file>`, ou une seule page HTML. */
export function readCodeFiles(body: string): CodeFile[] {
  const out = new Map<string, CodeFile>();
  for (const m of unfence(body).matchAll(/<file\s+path\s*=\s*["']([^"']+)["']\s*>([\s\S]*?)<\/file>/g)) {
    const path = cleanPath(m[1]);
    if (path && !clashes([...out.values()], path)) out.set(path.toLowerCase(), { path: adoptCase({ files: [...out.values()] }, path), content: `${code(m[2])}\n` });
  }
  if (!out.size && /<\w+[\s>]/.test(body) && !/<file\b/.test(body)) return [{ path: "index.html", content: `${code(body)}\n` }];
  return [...out.values()];
}

/** Applique `edits` à `doc` ; `seen` est le dossier tel que le modèle l'a vu. */
export function applyCodeEdits(doc: CodeDoc, seen: CodeDoc, edits: CodeEdit[]): ApplyResult & { doc: CodeDoc; renames: Map<string, string> } {
  /** Pour que l'onglet d'un fichier renommé le suive. */
  const renames = new Map<string, string>();
  let files = doc.files;
  let applied = 0;
  let skipped = 0;
  const problems = new Set<string>();
  const put = (path: string, next: CodeFile | null) => (files = next ? files.map((f) => (f.path === path ? next : f)) : files.filter((f) => f.path !== path));

  /** Le fichier visé, s'il n'a pas changé depuis l'envoi : ce que l'utilisateur vient d'écrire reste. */
  const untouched = (path: string): CodeFile | null => {
    const was = findFile(seen, path);
    const now = findFile(doc, path);
    if (!was || !now) return null;
    if (was.content === now.content) return now;
    problems.add(t("« {0} » a changé pendant la réponse : il n'a pas été modifié.", now.path));
    return null;
  };

  // Lignes : du bas vers le haut, pour que les numéros restent ceux que le modèle a vus.
  const byFile = new Map<string, Extract<CodeEdit, { op: "lines" }>[]>();
  for (const e of edits) if (e.op === "lines") byFile.set(e.file.toLowerCase(), [...(byFile.get(e.file.toLowerCase()) ?? []), e]);
  for (const [path, list] of byFile) {
    const file = untouched(path);
    if (!file || file.base64) {
      skipped += list.length;
      continue;
    }
    const end = file.content.endsWith("\n");
    const lines = (end ? file.content.slice(0, -1) : file.content).split("\n");
    if (file.content === "") lines.length = 0;
    let top = Infinity;
    // Insertions au même endroit : la dernière écrite est posée en premier, l'ordre du modèle est gardé.
    const order = list.map((e, i) => ({ e, i })).sort((a, b) => b.e.from - a.e.from || b.e.to - a.e.to || b.i - a.i);
    for (const { e } of order) {
      if (e.to >= top || e.from > lines.length + 1 || e.to > lines.length) {
        skipped++;
        continue;
      }
      lines.splice(e.from - 1, e.to - e.from + 1, ...e.lines);
      top = e.from;
      applied++;
    }
    put(file.path, { ...file, content: lines.join("\n") + (end || !file.content ? "\n" : "") });
  }

  for (const e of edits) {
    if (e.op === "lines") continue;
    const now = findFile({ files }, e.file);
    if (e.op === "file" && !now) {
      const problem = pathProblem({ files }, e.file);
      if (problem) {
        problems.add(problem);
        skipped++;
        continue;
      }
      files = [...files, { path: adoptCase({ files, folders: doc.folders }, e.file), content: e.content }];
      applied++;
      continue;
    }
    // Un fichier né de cette réponse n'a pas de version d'avant à protéger.
    if (!now || (findFile(doc, e.file) && !untouched(e.file))) {
      skipped++;
      continue;
    }
    if (e.op === "file") put(now.path, { path: now.path, content: e.content });
    else if (e.op === "delete") put(now.path, null);
    else if (e.op === "rename") {
      const problem = pathProblem({ files }, e.to, now.path);
      if (problem) {
        problems.add(problem);
        skipped++;
        continue;
      }
      const to = adoptCase({ files: files.filter((f) => f !== now), folders: doc.folders }, e.to);
      put(now.path, { ...now, path: to });
      renames.set(now.path, to);
    }
    applied++;
  }
  return { doc: normalizeCode({ files, folders: (doc.folders ?? []).filter((d) => !files.some((f) => isInside(f.path, d))) }), applied, skipped, problems: [...problems], renames };
}
