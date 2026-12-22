import type { JSONContent } from "@tiptap/core";
import { api } from "../api";
import type { PageMeta } from "../api/types";
import { useApp } from "./app";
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

/** Crée une page à partir d'un modèle (une page marquée comme telle). */
export async function createFromTemplate(tpl: PageMeta, parentId: string | null = null) {
  const { upsertPage, openPage, fail } = useApp.getState();
  try {
    await flushAll();
    const vars = templateVars();
    const doc = fillDoc((await api.pageGetContent(tpl.id)).data, vars);
    // Un modèle garde son type (dessin, carte mentale) ; une base sert de page texte.
    let page = await api.pageCreate(parentId, fillText(tpl.title, vars), tpl.kind === "database" ? "document" : tpl.kind);
    await api.pageSaveContent(page.id, doc);
    if (tpl.icon) page = await api.pageSetIcon(page.id, tpl.icon);
    upsertPage(page);
    openPage(page.id);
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
