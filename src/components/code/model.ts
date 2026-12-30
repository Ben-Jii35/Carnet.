// Dossier de code : une page qui contient des fichiers. Même forme et mêmes règles que `src-tauri/src/code.rs`.
import { t } from "../../i18n";

export interface CodeFile {
  /** Chemin relatif, avec des « / » : `css/style.css`. */
  path: string;
  content: string;
  /** Image ou police : `content` est en base64. */
  base64?: boolean;
}

export interface CodeDoc {
  files: CodeFile[];
  /** Dossiers vides : les autres se déduisent des fichiers. */
  folders?: string[];
}

/** Dossier de l'ordinateur relié à la page : son emplacement, et ce que Carnet n'en montre pas. */
export interface CodeLink {
  path: string;
  /** Introuvable : clé USB retirée, dossier déplacé, ou coffre ouvert sur un autre ordinateur. */
  missing: boolean;
  /** Fichiers trop gros, ou au-delà des limites. */
  hidden: number;
}

export function linkOf(data: unknown): CodeLink | null {
  const { link, missing, hidden } = (data ?? {}) as { link?: unknown; missing?: unknown; hidden?: unknown };
  return typeof link === "string" ? { path: link, missing: missing === true, hidden: Number(hidden) || 0 } : null;
}

/** Noms seulement, pour montrer l'arborescence sans charger les contenus. */
export interface CodePaths {
  files: string[];
  folders: string[];
}

export const normalizeCode = (data: unknown): CodeDoc => {
  const { files, folders } = (data ?? {}) as Partial<CodeDoc>;
  const empty = Array.isArray(folders) ? folders.filter((f) => typeof f === "string" && cleanPath(f) === f) : [];
  return {
    files: Array.isArray(files) ? files.filter((f) => typeof f?.path === "string" && typeof f.content === "string") : [],
    ...(empty.length && { folders: empty }),
  };
};

export const pathsOf = (doc: CodeDoc): CodePaths => ({ files: doc.files.map((f) => f.path), folders: doc.folders ?? [] });

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** `path` est `folder` ou se trouve dedans. */
export const isInside = (path: string, folder: string) => same(path, folder) || same(path.slice(0, folder.length + 1), `${folder}/`);
export const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const joinPath = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
/** Tous les dossiers qui contiennent `path`, du plus haut au plus proche. */
export const parentsOf = (path: string): string[] => path.split("/").slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join("/"));
export const findFile = (doc: CodeDoc, path: string) => doc.files.find((f) => same(f.path, path));

/** Chemin saisi ou proposé par l'IA, remis en forme ; `null` s'il ne peut pas nommer un fichier. */
export function cleanPath(raw: string): string | null {
  const parts = raw
    .trim()
    .replace(/\\/g, "/")
    .split("/")
    .map((p) => p.trim())
    .filter((p) => p && p !== ".");
  // eslint-disable-next-line no-control-regex
  if (!parts.length || parts.some((p) => p.endsWith(".") || /[<>:"|?*\u0000-\u001f\u007f-\u009f]/.test(p))) return null;
  const path = parts.join("/");
  return new TextEncoder().encode(path).length <= 240 ? path : null;
}

/** `path` est déjà un dossier, ou passe par un fichier : « css » ne peut pas être les deux. */
export const clashes = (files: CodeFile[], path: string) =>
  files.some((f) => same(f.path.slice(0, path.length + 1), `${path}/`) || same(path.slice(0, f.path.length + 1), `${f.path}/`));

/** Pourquoi `raw` ne peut pas être le nom d'un fichier du dossier, ou `null` si tout va bien. */
export function pathProblem(doc: CodeDoc, raw: string, current?: string): string | null {
  const path = cleanPath(raw);
  if (!path) return t("« {0} » n'est pas un nom de fichier valable.", raw.trim());
  if (doc.files.some((f) => same(f.path, path) && f.path !== current)) return t("« {0} » existe déjà dans ce dossier.", path);
  if (clashes(doc.files.filter((f) => f.path !== current), path)) return t("« {0} » existe déjà dans ce dossier.", path);
  return null;
}

export const isHtml = (path: string) => /\.html?$/i.test(path);

/** Page montrée dans l'aperçu : le fichier ouvert si c'est une page, sinon l'entrée du dossier. */
export function previewPath(doc: CodeDoc, active: string | null): string | null {
  if (active && isHtml(active) && findFile(doc, active)) return active;
  return (findFile(doc, "index.html") ?? doc.files.find((f) => isHtml(f.path)))?.path ?? null;
}

export interface TreeRow {
  path: string;
  name: string;
  depth: number;
  folder: boolean;
}

/** Lignes de l'arborescence : dossiers d'abord, puis fichiers, par ordre alphabétique. `closed` : dossiers repliés. */
export function treeRows({ files, folders }: CodePaths, closed: ReadonlySet<string>): TreeRow[] {
  const rows: TreeRow[] = [];
  const order = (a: string, b: string) => a.localeCompare(b, "fr", { numeric: true, sensitivity: "base" });
  // Un dossier vide compte comme un chemin qui se termine par « / ».
  const all = [...files, ...folders.map((f) => `${f}/`)];
  const walk = (prefix: string, depth: number) => {
    const inside = all.filter((p) => p.startsWith(prefix) && p !== prefix).map((p) => p.slice(prefix.length));
    for (const name of [...new Set(inside.filter((p) => p.includes("/")).map((p) => p.slice(0, p.indexOf("/"))))].sort(order)) {
      const path = prefix + name;
      rows.push({ path, name, depth, folder: true });
      if (!closed.has(path)) walk(`${path}/`, depth + 1);
    }
    for (const name of inside.filter((p) => !p.includes("/")).sort(order)) rows.push({ path: prefix + name, name, depth, folder: false });
  };
  walk("", 0);
  return rows;
}

// ---------- Changer l'arborescence ----------

/** Garde seulement les dossiers vides, une fois chacun. `also` : dossiers à garder s'ils viennent de se vider. */
function tidy(files: CodeFile[], folders: string[], also: string[] = []): CodeDoc {
  const all = [...new Set([...folders, ...also])].filter((d) => d && !files.some((f) => isInside(f.path, d)));
  const empty = all.filter((d, i) => !all.some((o, j) => j !== i && (isInside(o, d) ? !same(o, d) || j < i : false)));
  return { files, ...(empty.length && { folders: empty }) };
}

/**
 * `path` avec la casse des dossiers déjà là : « CSS/b.css » rejoint « css ». Sous Windows et macOS,
 * ce serait le même dossier sur le disque.
 */
export function adoptCase({ files, folders = [] }: CodeDoc, path: string): string {
  const known = new Map<string, string>();
  for (const d of [...files.flatMap((f) => parentsOf(f.path)), ...folders.flatMap((f) => [...parentsOf(f), f])]) if (!known.has(d.toLowerCase())) known.set(d.toLowerCase(), d);
  const name = nameOf(path);
  let folder = "";
  for (const part of path.split("/").slice(0, -1)) {
    const next = joinPath(folder, part);
    folder = known.get(next.toLowerCase()) ?? next;
  }
  return joinPath(folder, name);
}

/** Un chemin que le coffre refuserait bloquerait l'enregistrement de tout le dossier. */
export const pathTooLong = (doc: CodeDoc): boolean => [...doc.files.map((f) => f.path), ...(doc.folders ?? [])].some((p) => cleanPath(p) === null);

const exists = (doc: CodeDoc, path: string) => doc.files.some((f) => isInside(f.path, path)) || (doc.folders ?? []).some((d) => isInside(d, path));

export const addFile = (doc: CodeDoc, path: string, content = ""): CodeDoc => tidy([...doc.files, { path: adoptCase(doc, path), content }], doc.folders ?? []);
export const addFolder = (doc: CodeDoc, path: string): CodeDoc => tidy(doc.files, [...(doc.folders ?? []), adoptCase(doc, path)]);

/** Retire un fichier, ou un dossier et tout son contenu. Le dossier qui le contenait reste, même vide. */
export const removePath = (doc: CodeDoc, path: string): CodeDoc =>
  tidy(
    doc.files.filter((f) => !isInside(f.path, path)),
    (doc.folders ?? []).filter((d) => !isInside(d, path)),
    [parentOf(path)],
  );

/** Renomme ou déplace un fichier ou un dossier. `renames` : ancien chemin → nouveau, fichier par fichier. */
export function movePath(doc: CodeDoc, from: string, wanted: string): { doc: CodeDoc; renames: Map<string, string>; to: string } {
  const renames = new Map<string, string>();
  const to = adoptCase({ files: doc.files.filter((f) => !isInside(f.path, from)), folders: (doc.folders ?? []).filter((d) => !isInside(d, from)) }, wanted);
  const move = (p: string) => (isInside(p, from) ? to + p.slice(from.length) : p);
  const files = doc.files.map((f) => {
    const path = move(f.path);
    if (path === f.path) return f;
    renames.set(f.path, path);
    return { ...f, path };
  });
  return { doc: tidy(files, (doc.folders ?? []).map(move), same(parentOf(from), parentOf(to)) ? [] : [parentOf(from)]), renames, to };
}

/** Pourquoi `from` ne peut pas devenir `to`, ou `null`. */
export function moveProblem(doc: CodeDoc, from: string, to: string): string | null {
  const path = cleanPath(to);
  if (!path) return t("« {0} » n'est pas un nom de fichier valable.", nameOf(to.trim()));
  if (path !== from && !same(path, from) && isInside(path, from)) return t("Un dossier ne peut pas aller dans lui-même.");
  // Ce qui part avec le dossier ne peut pas gêner son arrivée.
  const rest = { files: doc.files.filter((f) => !isInside(f.path, from)), folders: (doc.folders ?? []).filter((d) => !isInside(d, from)) };
  if (exists(rest, path) || rest.files.some((f) => isInside(path, f.path))) return t("« {0} » existe déjà dans ce dossier.", nameOf(path));
  return null;
}

/** Pourquoi on ne peut pas créer `raw`, ou `null`. */
export function createProblem(doc: CodeDoc, raw: string): string | null {
  const path = cleanPath(raw);
  if (!path) return t("« {0} » n'est pas un nom de fichier valable.", raw.trim());
  return exists(doc, path) || doc.files.some((f) => isInside(path, f.path)) ? t("« {0} » existe déjà dans ce dossier.", path) : null;
}

/** Copie un fichier ou un dossier à côté de lui : « style copie.css », « style copie 2.css »… */
export function duplicatePath(doc: CodeDoc, path: string): { doc: CodeDoc; copy: string } {
  const isFile = !!findFile(doc, path);
  const name = nameOf(path);
  const dot = isFile ? name.lastIndexOf(".") : -1;
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let copy = "";
  for (let n = 1; !copy || exists(doc, copy); n++) copy = joinPath(parentOf(path), `${stem} ${t("copie")}${n > 1 ? ` ${n}` : ""}${ext}`);
  const to = (p: string) => copy + p.slice(path.length);
  return {
    doc: tidy([...doc.files, ...doc.files.filter((f) => isInside(f.path, path)).map((f) => ({ ...f, path: to(f.path) }))], [...(doc.folders ?? []), ...(doc.folders ?? []).filter((d) => isInside(d, path)).map(to)]),
    copy,
  };
}

// ---------- Rechercher et remplacer ----------

export interface CodeMatch {
  /** Ligne à partir de 1, colonnes à partir de 0. */
  line: number;
  from: number;
  to: number;
  text: string;
}
export interface SearchOptions {
  matchCase?: boolean;
}
const MAX_MATCHES = 1000;

const finder = (query: string, { matchCase }: SearchOptions) => new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "g" : "gi");

/** Où `query` apparaît, fichier par fichier. `more` : la limite est atteinte. */
export function searchCode(doc: CodeDoc, query: string, options: SearchOptions = {}): { files: { path: string; matches: CodeMatch[] }[]; total: number; more: boolean } {
  const files: { path: string; matches: CodeMatch[] }[] = [];
  let total = 0;
  if (!query) return { files, total, more: false };
  const re = finder(query, options);
  for (const f of [...doc.files].sort((a, b) => a.path.localeCompare(b.path, "fr"))) {
    if (f.base64) continue;
    const matches: CodeMatch[] = [];
    const lines = f.content.split("\n");
    for (let i = 0; i < lines.length && total < MAX_MATCHES; i++)
      for (const m of lines[i].matchAll(re)) {
        if (total >= MAX_MATCHES) break;
        matches.push({ line: i + 1, from: m.index, to: m.index + m[0].length, text: lines[i] });
        total++;
      }
    if (matches.length) files.push({ path: f.path, matches });
  }
  return { files, total, more: total >= MAX_MATCHES };
}

export function replaceCode(doc: CodeDoc, query: string, replacement: string, options: SearchOptions = {}): { doc: CodeDoc; count: number } {
  let count = 0;
  if (!query) return { doc, count };
  const re = finder(query, options);
  const files = doc.files.map((f) => {
    if (f.base64) return f;
    const content = f.content.replace(re, () => {
      count++;
      return replacement;
    });
    return content === f.content ? f : { ...f, content };
  });
  return { doc: { ...doc, files }, count };
}

/** Fichiers dont le nom contient les lettres tapées, dans l'ordre (« scjs » trouve « script.js »). */
export function quickFiles(paths: string[], query: string): string[] {
  const q = query.toLowerCase().replace(/\s+/g, "");
  const score = (p: string): number => {
    const path = p.toLowerCase();
    const name = nameOf(path);
    if (!q) return 0;
    if (name.startsWith(q)) return 0;
    if (name.includes(q)) return 1;
    if (path.includes(q)) return 2;
    let i = 0;
    for (const c of path) if (c === q[i]) i++;
    return i === q.length ? 3 : -1;
  };
  return paths
    .map((p) => ({ p, s: score(p) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || a.p.length - b.p.length || a.p.localeCompare(b.p, "fr"))
    .map((x) => x.p);
}

// ---------- Fichiers ajoutés depuis l'ordinateur ----------

const TEXT = /\.(html?|css|m?js|jsx|tsx?|json|svg|xml|csv|txt|md|ya?ml|toml|ini|sh|py|php|rb|sql|vue|scss|less|map|env|webmanifest)$|(^|\/)\.?[^./]+$/i;
/** Ce qu'un dossier de projet contient sans qu'on veuille le garder. */
const SKIPPED = /(^|\/)(node_modules|\.git|\.svn|__pycache__|\.DS_Store|Thumbs\.db)(\/|$)/i;
export const isSkipped = (path: string) => SKIPPED.test(path);
/** Le dossier est enregistré en entier à chaque modification : il doit rester léger. */
const MAX_BYTES = 10 * 1024 * 1024;

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Texte d'un fichier. Les vieilles pages sont souvent en Windows-1252 : lues en UTF-8, leurs accents seraient perdus. */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Ajoute des fichiers dans `into` (la racine par défaut) ; un fichier du même nom est remplacé. */
export async function addFiles(doc: CodeDoc, picked: File[], into = ""): Promise<{ doc: CodeDoc; added: string[]; problem?: string }> {
  const files = new Map(doc.files.map((f) => [f.path.toLowerCase(), f]));
  const added: string[] = [];
  const tooBig = { doc, added: [], problem: t("Trop volumineux : un dossier de code est limité à 10 Mo.") };
  const list = picked.map((file) => ({ file, raw: file.webkitRelativePath || file.name })).filter(({ raw }) => !SKIPPED.test(raw));
  // Un dossier ajouté à la racine d'un dossier de code vide : son propre nom ne sert à rien, `index.html` doit être en haut.
  const root = !into && !doc.files.length ? list[0]?.file.webkitRelativePath.split("/")[0] : undefined;
  for (const { file, raw } of list) {
    const clean = cleanPath(joinPath(into, root && raw.startsWith(`${root}/`) ? raw.slice(root.length + 1) : raw));
    if (!clean) continue;
    const path = adoptCase({ files: [...files.values()], folders: doc.folders }, clean);
    if (file.size > MAX_BYTES) return tooBig;
    if (clashes([...files.values()], path)) return { doc, added: [], problem: t("« {0} » existe déjà dans ce dossier.", path) };
    const bytes = new Uint8Array(await file.arrayBuffer());
    files.set(path.toLowerCase(), TEXT.test(path) ? { path, content: decode(bytes).replace(/\r\n?/g, "\n") } : { path, content: toBase64(bytes), base64: true });
    added.push(path);
    // Ce qui est remplacé ne compte plus.
    if ([...files.values()].reduce((n, f) => n + f.content.length, 0) > MAX_BYTES) return tooBig;
  }
  return { doc: tidy([...files.values()], doc.folders ?? []), added };
}
