// Export du coffre entier (Markdown, CSV, SVG) ; import Notion (ZIP ou dossier), Obsidian et Markdown.
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import { docToMarkdown, markdownToDoc } from "../components/editor/markdown";
import { ID_REF, linkWikiRefs, rewriteFileLinks, stripFrontmatter, stripNotionProps } from "./importLinks";
import { databaseFromRows, type CsvDatabase } from "../components/database/importCsv";
import { parseCsv } from "../components/database/csv";
import type { Database, ImportedCsv, ImportedFile, ImportedTree, Row } from "../api/types";
import { filesOf, scalar, sortRows, toCsv } from "../components/database/logic";
import type { DrawingScene } from "../components/drawing/DrawingView";
import { flushAll } from "../components/editor/autosave";
import { normalize, toMarkdownList } from "../components/mindmap/model";
import { useApp } from "./app";
import { displayTitle } from "./tree";
import { exportPaths } from "./exportPaths";
import { plural, t as tl } from "../i18n";

export interface ExportReport {
  written: number;
  skipped: { locked: number; failed: number };
}

/** Fiche d'une base : ses valeurs en tête du fichier, dans la forme lue par Obsidian. */
export function frontMatter(db: Database, row: Row, titles: Map<string, string>): string {
  const lines = db.properties.flatMap((p) => {
    const v = scalar(db, row, p, titles);
    if (v === null || v === "" || (p.type === "checkbox" && row.values[p.id] === undefined)) return [];
    const key = /^[\p{L}\p{N}_][\p{L}\p{N}_ -]*$/u.test(p.name) ? p.name : JSON.stringify(p.name);
    return `${key}: ${typeof v !== "string" || p.type === "date" ? v : JSON.stringify(v)}`;
  });
  return lines.length ? `---\n${lines.join("\n")}\n---\n\n` : "";
}

/** Fichiers des colonnes d'une fiche, en liens : ils sont copiés avec ceux des pages. */
export const columnFiles = (db: Database, row: Row): string =>
  db.properties
    .filter((p) => p.type === "file" && filesOf(row.values[p.id]).length)
    .map((p) => `${p.name} : ${filesOf(row.values[p.id]).map((f) => `[${f.name.replace(/[[\]]/g, "")}](carnet-file:${f.fileId})`).join(", ")}\n\n`)
    .join("");

/** Tout le coffre : pages et cartes en Markdown, bases en CSV (et leurs fiches), dessins en SVG, dossiers de code tels quels. */
export async function exportVault(): Promise<ExportReport | null> {
  const { pages, fail, toast } = useApp.getState();
  const dir = await open({ directory: true, title: tl("Dossier où exporter le coffre") });
  if (typeof dir !== "string") return null;
  try {
    await flushAll();
    const paths = exportPaths(pages);
    const titles = new Map(pages.map((p) => [p.id, displayTitle(p)]));
    const entries: { path: string; content: string }[] = [];
    const folders: { id: string; path: string }[] = [];
    const skipped = { locked: 0, failed: 0 };
    const sheets = new Map<string, { db: Database; row: Row }>();
    for (const p of pages) {
      const path = paths.get(p.id);
      if (!path || p.kind !== "database") continue;
      // Ses fiches, verrouillées aussi, sont laissées de côté plus bas.
      if (p.isLocked) {
        skipped.locked++;
        continue;
      }
      const db = await api.dbGet(p.id);
      const rows = sortRows(db, db.rows.filter((r) => r.page.trashedAt === null), []);
      for (const row of rows) sheets.set(row.page.id, { db, row });
      entries.push({ path: `${path}.csv`, content: toCsv(db, rows, db.properties, titles) });
    }
    for (const p of pages) {
      const path = paths.get(p.id);
      if (!path || p.kind === "folder" || p.kind === "database") continue;
      if (p.isLocked) {
        skipped.locked++;
        continue;
      }
      if (p.kind === "code") {
        folders.push({ id: p.id, path });
        continue;
      }
      const { data } = await api.pageGetContent(p.id);
      if (p.kind === "document") {
        const body = docToMarkdown(data);
        const sheet = sheets.get(p.id);
        const files = sheet ? columnFiles(sheet.db, sheet.row) : "";
        // Une fiche sans texte ni fichier est déjà toute entière dans le CSV.
        if (sheet && !body.trim() && !files) continue;
        const head = sheet ? frontMatter(sheet.db, sheet.row, titles) : "";
        entries.push({ path: `${path}.md`, content: `${head}# ${displayTitle(p)}\n\n${files}${body}\n` });
      } else if (p.kind === "mindmap") {
        const d = normalize(data, p.title);
        entries.push({ path: `${path}.md`, content: `# ${d.root.text || displayTitle(p)}\n\n${toMarkdownList(d.root)}\n` });
      } else {
        try {
          const { sceneToSvg } = await import("../components/drawing/svg");
          const svg = await sceneToSvg(data as Partial<DrawingScene>);
          entries.push({ path: `${path}.svg`, content: new XMLSerializer().serializeToString(svg) });
        } catch {
          skipped.failed++; // un dessin illisible n'empêche pas d'exporter le reste
        }
      }
    }
    let written = await api.markdownExportVault(dir, entries);
    for (const { id, path } of folders) {
      try {
        written += (await api.codeExport(id, dir, path, true)).files;
      } catch {
        skipped.failed++;
      }
    }
    toast(
      plural(written, "{0} fichier exporté", "{0} fichiers exportés") +
        (skipped.locked ? tl(" · {0} verrouillée(s) ignorée(s)", skipped.locked) : "") +
        (skipped.failed ? ` · ${plural(skipped.failed, "{0} page non exportée", "{0} pages non exportées")}` : ""),
    );
    return { written, skipped };
  } catch (e) {
    fail(e);
    return null;
  }
}

export type ImportSource = "notion" | "obsidian" | "folder";

const PICK_TITLE: Record<ImportSource, string> = {
  notion: tl("Export Notion (archive .zip ou dossier décompressé)"),
  obsidian: tl("Coffre Obsidian (dossier)"),
  folder: tl("Dossier de fichiers Markdown"),
};

/** Choisit la source puis importe, dans `parentId` ou un nouveau dossier. Notion : archive .zip ou dossier ; les autres : un dossier. */
export async function importFolder(source: ImportSource = "folder", parentId: string | null = null): Promise<number> {
  const picked =
    source === "notion"
      ? await open({ title: PICK_TITLE.notion, filters: [{ name: tl("Export Notion"), extensions: ["zip"] }] })
      : await open({ directory: true, title: PICK_TITLE[source] });
  if (typeof picked !== "string") return 0;
  return importTreeFrom(picked, parentId);
}

/** Importe un dossier Markdown ou une archive Notion, arborescence gardée, dans le dossier `parentId`, sinon dans un nouveau dossier du coffre. */
export async function importTreeFrom(path: string, parentId: string | null = null): Promise<number> {
  const { fail, toast, refreshPages, openPage } = useApp.getState();
  try {
    const tree = await api.markdownImportDir(path);
    if (!tree.files.length && !tree.csvs.length) {
      toast(tl("Aucun fichier Markdown ou CSV trouvé ici"));
      return 0;
    }
    const name = (path.split(/[\\/]/).filter(Boolean).pop() ?? "Import").replace(/\.zip$/i, "");
    const root = parentId ?? (await api.pageCreate(null, tl("Import — {0}", name), "folder")).id;
    const count = await importTree(tree, root);
    await refreshPages();
    openPage(root);
    const folder = useApp.getState().pages.find((p) => p.id === root);
    toast(tl("{0} page(s) importée(s) dans « {1} »", count, folder ? displayTitle(folder) : name));
    return count;
  } catch (e) {
    fail(e);
    return 0;
  }
}

/**
 * Crée les pages d'un import sous `rootId`. Une page et le dossier du même nom (sous-pages
 * Notion) ne font qu'un : les fichiers du dossier deviennent ses sous-pages. Un CSV devient une
 * base de données, et les pages de son dossier remplissent ses lignes.
 */
export async function importTree(tree: ImportedTree, rootId: string): Promise<number> {
  const containers = new Map<string, string>([["", rootId]]);
  const databases = new Map<string, CsvDatabase>();
  const folderFor = async (parts: string[]): Promise<string> => {
    let key = "";
    let parent = rootId;
    for (const part of parts) {
      key = key ? `${key}/${part}` : part;
      let id = containers.get(key);
      if (!id) {
        id = (await api.pageCreate(parent, part, "folder")).id;
        containers.set(key, id);
      }
      parent = id;
    }
    return parent;
  };
  const keyOf = (folders: string[], name: string) => [...folders, name].join("/");
  type Item = { kind: "csv"; csv: ImportedCsv } | { kind: "md"; file: ImportedFile };
  const items: Item[] = [...tree.csvs.map((csv) => ({ kind: "csv" as const, csv })), ...tree.files.map((file) => ({ kind: "md" as const, file }))];
  // Les parents avant les enfants ; à profondeur égale, les bases avant les pages (lignes).
  const depth = (i: Item) => (i.kind === "csv" ? i.csv.folders.length : i.file.folders.length);
  items.sort((a, b) => depth(a) - depth(b) || (a.kind === b.kind ? 0 : a.kind === "csv" ? -1 : 1));

  // 1) Créer toutes les pages, 2) écrire leur contenu : un lien peut viser une page importée plus loin.
  const created: { id: string; file: ImportedFile; strip: string[] }[] = [];
  const byTitle = new Map<string, { id: string; title: string }>();
  const byPath = new Map<string, string>();
  const byId = new Map<string, { id: string; title: string }>();
  for (const p of useApp.getState().pages) if (p.trashedAt === null && p.kind !== "folder") byTitle.set(p.title.toLowerCase(), { id: p.id, title: p.title });
  let count = 0;
  for (const it of items) {
    if (it.kind === "csv") {
      const rows = parseCsv(it.csv.text);
      if (rows.length < 1) continue;
      const parent = await folderFor(it.csv.folders);
      const db = await databaseFromRows(parent, it.csv.title, rows);
      const key = keyOf(it.csv.folders, it.csv.title);
      databases.set(key, db);
      if (!containers.has(key)) containers.set(key, db.page.id);
      count++;
      continue;
    }
    const f = it.file;
    const db = databases.get(f.folders.join("/"));
    let id: string;
    let title = f.title;
    const rowId = db?.rows.get(f.title.toLowerCase()) ?? db?.rows.get(f.name.toLowerCase());
    if (db && rowId) {
      id = rowId;
      db.rows.delete(f.title.toLowerCase());
      db.rows.delete(f.name.toLowerCase());
    } else if (db) {
      id = (await api.dbAddRow(db.page.id, f.title)).page.id;
    } else {
      const page = await api.pageCreate(await folderFor(f.folders), f.title);
      id = page.id;
      title = page.title;
    }
    const key = keyOf(f.folders, f.name);
    if (!containers.has(key)) containers.set(key, id);
    byTitle.set(f.title.toLowerCase(), { id, title });
    if (f.name.toLowerCase() !== f.title.toLowerCase()) byTitle.set(f.name.toLowerCase(), { id, title });
    byPath.set(f.path, id);
    byId.set(id, { id, title });
    created.push({ id, file: f, strip: db?.columns ?? [] });
    count++;
  }
  const resolve = (t: string) =>
    t.startsWith(ID_REF) ? (byId.get(t.slice(ID_REF.length)) ?? null) : (byTitle.get(t.toLowerCase()) ?? byTitle.get(t.split("/").pop()!.toLowerCase()) ?? null);
  const resolvePath = (p: string) => byPath.get(p) ?? null;
  for (const c of created) {
    let md = stripFrontmatter(c.file.markdown);
    if (c.strip.length) md = stripNotionProps(md, c.strip);
    md = rewriteFileLinks(md, c.file.path, resolvePath);
    if (md.trim()) await api.pageSaveContent(c.id, linkWikiRefs(markdownToDoc(md), resolve));
  }
  return count;
}

/** Importe un ou plusieurs fichiers Markdown, dans `parentId` ou à la racine du coffre. */
export async function importMarkdownFiles(parentId: string | null = null) {
  const { upsertPage, openPage, fail, toast } = useApp.getState();
  const picked = await open({ multiple: true, title: tl("Importer du Markdown"), filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }] });
  const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
  let last: string | null = null;
  for (const path of paths) {
    try {
      const imp = await api.markdownImport(path);
      const page = await api.pageCreate(parentId, imp.title);
      const byTitle = new Map(useApp.getState().pages.filter((p) => p.trashedAt === null && p.kind !== "folder").map((p) => [p.title.toLowerCase(), { id: p.id, title: p.title }]));
      await api.pageSaveContent(page.id, linkWikiRefs(markdownToDoc(stripFrontmatter(imp.markdown)), (t) => byTitle.get(t.toLowerCase()) ?? null));
      upsertPage(page);
      last = page.id;
    } catch (e) {
      fail(e);
    }
  }
  if (last) {
    openPage(last);
    toast(tl("{0} fichier(s) importé(s)", paths.length));
  }
}
