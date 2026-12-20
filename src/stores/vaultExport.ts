// Export du coffre entier en Markdown et import d'un dossier Markdown (Obsidian, Notion…).
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import { docToMarkdown, markdownToDoc } from "../components/editor/markdown";
import { linkWikiRefs, stripFrontmatter } from "./importLinks";
import { flushAll } from "../components/editor/autosave";
import { normalize, toMarkdownList } from "../components/mindmap/model";
import { useApp } from "./app";
import { displayTitle } from "./tree";
import { exportPaths } from "./exportPaths";

export interface ExportReport {
  written: number;
  skipped: { locked: number; other: number };
}

export async function exportVault(): Promise<ExportReport | null> {
  const { pages, fail, toast } = useApp.getState();
  const dir = await open({ directory: true, title: "Dossier où exporter le coffre" });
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
      `${written} page(s) exportée(s)` +
        (skipped.locked ? ` · ${skipped.locked} verrouillée(s) ignorée(s)` : "") +
        (skipped.other ? ` · ${skipped.other} base(s) ou dessin(s) non convertis` : ""),
    );
    return { written, skipped };
  } catch (e) {
    fail(e);
    return null;
  }
}

/** Importe un dossier de fichiers Markdown dans un nouveau dossier du coffre, en gardant l'arborescence. */
export async function importFolder(): Promise<number> {
  const { fail, toast, refreshPages, openPage } = useApp.getState();
  const dir = await open({ directory: true, title: "Importer un dossier Markdown (Obsidian, Notion, Logseq…)" });
  if (typeof dir !== "string") return 0;
  try {
    const files = await api.markdownImportDir(dir);
    if (!files.length) {
      toast("Aucun fichier Markdown dans ce dossier");
      return 0;
    }
    const name = dir.split(/[\\/]/).filter(Boolean).pop() ?? "Import";
    const root = await api.pageCreate(null, `Import — ${name}`, "folder");
    const folders = new Map<string, string>([["", root.id]]);
    const folderFor = async (parts: string[]): Promise<string> => {
      let key = "";
      let parent = root.id;
      for (const part of parts) {
        key = key ? `${key}/${part}` : part;
        let id = folders.get(key);
        if (!id) {
          id = (await api.pageCreate(parent, part, "folder")).id;
          folders.set(key, id);
        }
        parent = id;
      }
      return parent;
    };
    // 1) Créer toutes les pages, 2) écrire leur contenu : un [[lien]] peut viser une page importée plus loin.
    const created: { id: string; markdown: string }[] = [];
    const byTitle = new Map<string, { id: string; title: string }>();
    for (const p of useApp.getState().pages) if (p.trashedAt === null && p.kind !== "folder") byTitle.set(p.title.toLowerCase(), { id: p.id, title: p.title });
    for (const f of files) {
      const parent = await folderFor(f.folders);
      const page = await api.pageCreate(parent, f.title);
      byTitle.set(f.title.toLowerCase(), { id: page.id, title: page.title });
      created.push({ id: page.id, markdown: stripFrontmatter(f.markdown) });
    }
    const resolve = (t: string) => byTitle.get(t.toLowerCase()) ?? byTitle.get(t.split("/").pop()!.toLowerCase()) ?? null;
    for (const c of created) {
      if (c.markdown.trim()) await api.pageSaveContent(c.id, linkWikiRefs(markdownToDoc(c.markdown), resolve));
    }
    await refreshPages();
    openPage(root.id);
    toast(`${files.length} page(s) importée(s) dans « Import — ${name} »`);
    return files.length;
  } catch (e) {
    fail(e);
    return 0;
  }
}
