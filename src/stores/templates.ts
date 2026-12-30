import type { JSONContent } from "@tiptap/core";
import { api } from "../api";
import type { PageMeta } from "../api/types";
import { useApp } from "./app";
import { useCategories } from "./categories";
import { flushAll } from "../components/editor/autosave";
import { t as tl } from "../i18n";

const p = (text?: string): JSONContent => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const h = (level: number, text: string): JSONContent => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const tasks = (...items: string[]): JSONContent => ({
  type: "taskList",
  content: items.map((t) => ({ type: "taskItem", attrs: { checked: false }, content: [p(t)] })),
});
const bullets = (...items: string[]): JSONContent => ({
  type: "bulletList",
  content: items.map((t) => ({ type: "listItem", content: [p(t)] })),
});

/** Contenu de la note du jour tant qu'aucun modèle personnel n'est choisi (Paramètres → Général). */
export const DEFAULT_JOURNAL = {
  icon: "📅",
  doc: (): JSONContent => ({
    type: "doc",
    content: [h(2, tl("Priorités")), tasks("", "", ""), h(2, "Notes"), p(), h(2, "Gratitude"), bullets("")],
  }),
};

const DAYS_FR = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Numéro de semaine ISO 8601. */
export function isoWeek(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y0.getTime()) / 86_400_000 + 1) / 7);
}

/** Valeurs des variables d'un modèle personnel : {{date}}, {{heure}}, {{jour}}, {{semaine}}… */
export function templateVars(now = new Date()): Record<string, string> {
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${DAYS_FR[now.getDay()]} ${now.getDate()} ${MONTHS_FR[now.getMonth()]} ${now.getFullYear()}`,
    jour: DAYS_FR[now.getDay()],
    mois: MONTHS_FR[now.getMonth()],
    annee: String(now.getFullYear()),
    année: String(now.getFullYear()),
    heure: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    semaine: String(isoWeek(now)),
    iso: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
  };
}

/** Remplace les {{variables}} connues dans un texte ; les autres restent telles quelles. */
export function fillText(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([\wéè]+)\s*\}\}/gi, (all, k: string) => vars[k.toLowerCase()] ?? all);
}

/** Même chose dans tout un document TipTap. */
export function fillDoc<T>(doc: T, vars: Record<string, string>): T {
  const walk = (n: JSONContent): JSONContent => ({
    ...n,
    ...(typeof n.text === "string" ? { text: fillText(n.text, vars) } : {}),
    ...(n.content ? { content: n.content.map(walk) } : {}),
  });
  return doc && typeof doc === "object" ? (walk(doc as JSONContent) as T) : doc;
}

/** Modèles de page. Ceux d'une base (ses modèles de fiche) ne servent que dans cette base. */
export function pageTemplates(pages: PageMeta[]): PageMeta[] {
  const bases = new Set(pages.filter((p) => p.kind === "database").map((p) => p.id));
  return pages.filter((p) => p.isTemplate && p.trashedAt === null && !(p.parentId && bases.has(p.parentId)));
}

/** Copie d'un modèle dans `parentId`, ses {{variables}} remplies. */
export async function instantiate(tpl: PageMeta, parentId: string | null): Promise<PageMeta> {
  await flushAll();
  const vars = templateVars();
  // Une copie complète : couverture, catégories, propriétés, et pour une base ses colonnes, vues et fiches.
  const page = await api.pageFromTemplate(tpl.id, parentId, fillText(tpl.title, vars));
  const { data } = await api.pageGetContent(page.id);
  const doc = fillDoc(data, vars);
  if (JSON.stringify(doc) !== JSON.stringify(data)) await api.pageSaveContent(page.id, doc);
  return page;
}

/** Crée une page à partir d'un modèle (une page marquée comme telle). */
export async function createFromTemplate(tpl: PageMeta, parentId: string | null = null) {
  const { upsertPage, openPage, refreshPages, fail } = useApp.getState();
  try {
    const page = await instantiate(tpl, parentId);
    upsertPage(page);
    openPage(page.id);
    void refreshPages();
    void useCategories.getState().load();
  } catch (e) {
    fail(e);
  }
}

/** Crée un modèle vide et l'ouvre pour le remplir. */
export async function createTemplate() {
  const { upsertPage, openPage, fail } = useApp.getState();
  try {
    const page = await api.pageCreate(null, "", "document");
    upsertPage(await api.pageSetTemplate(page.id, true));
    openPage(page.id);
  } catch (e) {
    fail(e);
  }
}
