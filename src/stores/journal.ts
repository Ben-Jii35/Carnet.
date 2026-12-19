import { api } from "../api";
import type { PageMeta } from "../api/types";
import { journalTitle } from "../components/home/format";
import { flushAll } from "../components/editor/autosave";
import { useApp } from "./app";
import { BUILTIN_TEMPLATES } from "./templates";

const pad = (n: number) => String(n).padStart(2, "0");

/** Trouve ou crée la note du jour (dans le dossier « Journal »), sans l'ouvrir. */
async function ensureJournal(): Promise<PageMeta> {
  const { pages, upsertPage } = useApp.getState();
  const title = journalTitle();
  const existing = pages.find((p) => p.trashedAt === null && p.kind === "document" && p.title === title);
  if (existing) return existing;
  let folder = pages.find((p) => p.trashedAt === null && p.kind === "folder" && p.parentId === null && p.title === "Journal");
  if (!folder) {
    folder = await api.pageCreate(null, "Journal", "folder");
    upsertPage(folder);
  }
  const tpl = BUILTIN_TEMPLATES.find((t) => t.key === "journal")!;
  let page = await api.pageCreate(folder.id, title, "document");
  await api.pageSaveContent(page.id, tpl.doc());
  page = await api.pageSetIcon(page.id, tpl.icon);
  upsertPage(page);
  return page;
}

/** Ouvre la note du jour, en la créant depuis le modèle si besoin. */
export async function openJournal() {
  const { openPage, fail } = useApp.getState();
  try {
    openPage((await ensureJournal()).id);
  } catch (e) {
    fail(e);
  }
}

/** Ajoute « HH:MM — texte » à la fin de la note du jour, sans quitter l'écran courant. */
export async function appendToJournal(text: string): Promise<boolean> {
  const { fail, upsertPage } = useApp.getState();
  try {
    await flushAll();
    const page = await ensureJournal();
    if (page.isLocked) throw new Error("La note du jour est verrouillée.");
    const content = await api.pageGetContent(page.id);
    const doc = (content.data && typeof content.data === "object" ? content.data : { type: "doc", content: [] }) as {
      type: string;
      content?: unknown[];
    };
    const now = new Date();
    const line = {
      type: "paragraph",
      content: [
        { type: "text", marks: [{ type: "bold" }], text: `${pad(now.getHours())}:${pad(now.getMinutes())}` },
        { type: "text", text: ` — ${text}` },
      ],
    };
    await api.pageSaveContent(page.id, { ...doc, content: [...(doc.content ?? []), line] });
    upsertPage({ ...page, updatedAt: Date.now() });
    return true;
  } catch (e) {
    fail(e);
    return false;
  }
}
