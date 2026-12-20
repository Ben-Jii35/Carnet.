// Export du coffre entier en Markdown ; import Notion (ZIP ou dossier), Obsidian et Markdown.
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import { docToMarkdown, markdownToDoc } from "../components/editor/markdown";
import { ID_REF, linkWikiRefs, rewriteFileLinks, stripFrontmatter, stripNotionProps } from "./importLinks";
import { databaseFromRows, type CsvDatabase } from "../components/database/importCsv";
import { parseCsv } from "../components/database/csv";
import type { ImportedCsv, ImportedFile, ImportedTree } from "../api/types";
import { flushAll } from "../components/editor/autosave";
import { normalize, toMarkdownList } from "../components/mindmap/model";
import { useApp } from "./app";
import { displayTitle } from "./tree";
import { exportPaths } from "./exportPaths";
import { t as tl } from "../i18n";

export interface ExportReport {
  written: number;
  skipped: { locked: number; other: number };
}

export async function exportVault(): Promise<ExportReport | null> {
  const { pages, fail, toast } = useApp.getState();
  const dir = await open({ directory: true, title: tl("Dossier où exporter le coffre") });
  if (typeof dir !== "string") return null;
  try {
    await flushAll();
    const paths = exportPaths(pages);
    const entries: { path: string; markdown: string }[] = [];
    const skipped = { locked: 0, other: 0 };
    for (const p of pages) {
      const path = paths.get(p.id);
      if (!path || p.kind === "folder") continue;
      if (p.isLocked) {
        skipped.locked++;
        continue;
      }
      if (p.kind === "document") {
        const c = await api.pageGetContent(p.id);
        entries.push({ path: `${path}.md`, markdown: `# ${displayTitle(p)}\n\n${docToMarkdown(c.data)}\n` });
      } else if (p.kind === "mindmap") {
        const c = await api.pageGetContent(p.id);
        const d = normalize(c.data, p.title);
        entries.push({ path: `${path}.md`, markdown: `# ${d.root.text || displayTitle(p)}\n\n${toMarkdownList(d.root)}\n` });
      } else skipped.other++;
    }
    const written = await api.markdownExportVault(dir, entries);
    toast(
      tl("{0} page(s) exportée(s)", written) +
        (skipped.locked ? tl(" · {0} verrouillée(s) ignorée(s)", skipped.locked) : "") +
        (skipped.other ? ` · ${skipped.other} base(s) ou dessin(s) non convertis` : ""),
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

/** Choisit la source puis importe. Notion : archive .zip ou dossier ; les autres : un dossier. */
export async function importFolder(source: ImportSource = "folder"): Promise<number> {
  const picked =
    source === "notion"
      ? await open({ title: PICK_TITLE.notion, filters: [{ name: tl("Export Notion"), extensions: ["zip"] }] })
      : await open({ directory: true, title: PICK_TITLE[source] });
  if (typeof picked !== "string") return 0;
  return importTreeFrom(picked);
}

/** Importe un dossier Markdown ou une archive Notion dans un nouveau dossier du coffre, arborescence gardée. */
export async function importTreeFrom(path: string): Promise<number> {
  const { fail, toast, refreshPages, openPage } = useApp.getState();
  try {
    const tree = await api.markdownImportDir(path);
    if (!tree.files.length && !tree.csvs.length) {
      toast(tl("Aucun fichier Markdown ou CSV trouvé ici"));
      return 0;
    }
    const name = (path.split(/[\\/]/).filter(Boolean).pop() ?? "Import").replace(/\.zip$/i, "");
    const root = await api.pageCreate(null, tl("Import — {0}", name), "folder");
    const count = await importTree(tree, root.id);
    await refreshPages();
    openPage(root.id);
    toast(tl("{0} page(s) importée(s) dans « Import — {1} »", count, name));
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

/** Importe un ou plusieurs fichiers Markdown à la racine du coffre. */
export async function importMarkdownFiles() {
  const { upsertPage, openPage, fail, toast } = useApp.getState();
  const picked = await open({ multiple: true, title: tl("Importer du Markdown"), filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }] });
  const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
  let last: string | null = null;
  for (const path of paths) {
    try {
      const imp = await api.markdownImport(path);
      const page = await api.pageCreate(null, imp.title);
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
