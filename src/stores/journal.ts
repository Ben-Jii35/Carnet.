import { api } from "../api";
import type { PageMeta } from "../api/types";
import { journalTitle } from "../components/home/format";
export { journalDateOf } from "../components/home/format";
import { flushAll } from "../components/editor/autosave";
import { useApp } from "./app";
import { BUILTIN_TEMPLATES, fillDoc, templateVars } from "./templates";

const pad = (n: number) => String(n).padStart(2, "0");

const tplKey = () => `carnet.journalTemplate.${useApp.getState().vault?.id ?? ""}`;

/** Modèle personnel choisi pour la note du jour (null = modèle intégré). */
export function getJournalTemplate(): string | null {
  try {
    return localStorage.getItem(tplKey());
  } catch {
    return null;
  }
}

export function setJournalTemplate(id: string | null) {
  try {
    if (id) localStorage.setItem(tplKey(), id);
    else localStorage.removeItem(tplKey());
  } catch {
    /* indisponible : on garde le modèle intégré */
  }
}

async function journalDoc(date = new Date()): Promise<{ doc: unknown; icon: string | null }> {
  const id = getJournalTemplate();
  const tpl = id ? useApp.getState().pages.find((p) => p.id === id && p.isTemplate && p.trashedAt === null) : undefined;
  if (tpl && tpl.kind === "document" && !tpl.isLocked) {
    try {
      return { doc: fillDoc((await api.pageGetContent(tpl.id)).data, templateVars(date)), icon: tpl.icon };
    } catch {
      /* modèle illisible : on retombe sur le modèle intégré */
    }
  }
  const b = BUILTIN_TEMPLATES.find((t) => t.key === "journal")!;
  return { doc: b.doc(), icon: b.icon };
}

/** Trouve ou crée la note d'un jour (dans le dossier « Journal »), sans l'ouvrir. */
export async function ensureJournal(date = new Date()): Promise<PageMeta> {
  const { pages, upsertPage } = useApp.getState();
  const title = journalTitle(date);
  const existing = pages.find((p) => p.trashedAt === null && p.kind === "document" && p.title === title);
  if (existing) return existing;
  let folder = pages.find((p) => p.trashedAt === null && p.kind === "folder" && p.parentId === null && p.title === "Journal");
  if (!folder) {
    folder = await api.pageCreate(null, "Journal", "folder");
    upsertPage(folder);
  }
  const tpl = await journalDoc(date);
  let page = await api.pageCreate(folder.id, title, "document");
  await api.pageSaveContent(page.id, tpl.doc);
  if (tpl.icon) page = await api.pageSetIcon(page.id, tpl.icon);
  upsertPage(page);
  return page;
}

/** Ouvre la note du jour (ou d'un autre jour), en la créant depuis le modèle si besoin. */
export async function openJournal(date?: Date) {
  const { openPage, fail } = useApp.getState();
  try {
    await flushAll();
    openPage((await ensureJournal(date)).id);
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
