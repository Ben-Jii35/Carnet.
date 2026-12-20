import type { JSONContent } from "@tiptap/core";
import { api } from "../api";
import type { PageMeta } from "../api/types";
import { useApp } from "./app";
import { locale, t as tl } from "../i18n";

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

export interface BuiltinTemplate {
  key: string;
  title: string;
  icon: string;
  doc: () => JSONContent;
}

/** Modèles fournis avec l'application. Les modèles de l'utilisateur sont des pages marquées. */
export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
  {
    key: "journal",
    title: tl("Journal du jour"),
    icon: "📅",
    doc: () => ({
      type: "doc",
      content: [h(2, tl("Priorités")), tasks("", "", ""), h(2, "Notes"), p(), h(2, "Gratitude"), bullets("")],
    }),
  },
  {
    key: "reunion",
    title: tl("Compte rendu de réunion"),
    icon: "🗣",
    doc: () => ({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: tl("Date : ") }, { type: "text", text: new Date().toLocaleDateString(locale()) }] },
        { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: tl("Participants : ") }] },
        h(2, tl("Ordre du jour")),
        bullets(""),
        h(2, tl("Décisions")),
        bullets(""),
        h(2, "Actions"),
        tasks(""),
      ],
    }),
  },
  {
    key: "projet",
    title: tl("Projet"),
    icon: "🎯",
    doc: () => ({
      type: "doc",
      content: [
        { type: "callout", attrs: { variant: "note" }, content: [p(tl("Objectif du projet en une phrase."))] },
        h(2, tl("Contexte")),
        p(),
        h(2, tl("Étapes")),
        tasks("", ""),
        h(2, tl("Ressources")),
        bullets(""),
      ],
    }),
  },
  {
    key: "semaine",
    title: tl("Revue de la semaine"),
    icon: "🗓",
    doc: () => ({
      type: "doc",
      content: [
        h(2, tl("Ce qui s'est bien passé")),
        bullets(""),
        h(2, tl("Ce qui a coincé")),
        bullets(""),
        h(2, tl("Appris cette semaine")),
        p(),
        h(2, tl("Trois priorités pour la semaine prochaine")),
        tasks("", "", ""),
      ],
    }),
  },
  {
    key: "lecture",
    title: tl("Fiche de lecture"),
    icon: "📖",
    doc: () => ({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: tl("Auteur : ") }] },
        { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: tl("Note : ") }, { type: "text", text: "☆☆☆☆☆" }] },
        h(2, tl("En une phrase")),
        p(),
        h(2, tl("Idées clés")),
        bullets("", ""),
        h(2, tl("Citations")),
        { type: "blockquote", content: [p()] },
        h(2, tl("Ce que j'en retiens")),
        p(),
      ],
    }),
  },
  {
    key: "recette",
    title: tl("Recette"),
    icon: "🍲",
    doc: () => ({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: tl("Pour : ") }, { type: "text", text: tl("4 personnes · ") }, { type: "text", marks: [{ type: "bold" }], text: tl("Temps : ") }] },
        h(2, tl("Ingrédients")),
        tasks("", "", ""),
        h(2, tl("Préparation")),
        { type: "orderedList", content: ["", ""].map((t) => ({ type: "listItem", content: [p(t)] })) },
        h(2, tl("Astuces")),
        p(),
      ],
    }),
  },
  {
    key: "voyage",
    title: tl("Voyage"),
    icon: "✈️",
    doc: () => ({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: tl("Dates : ") }] },
        h(2, tl("À réserver")),
        tasks("Transport", tl("Logement"), tl("Assurance")),
        h(2, tl("Valise")),
        tasks(tl("Papiers d'identité"), tl("Chargeurs"), ""),
        h(2, "Programme"),
        bullets(""),
        h(2, "Budget"),
        {
          type: "table",
          content: [
            { type: "tableRow", content: [tl("Poste"), tl("Prévu"), tl("Réel")].map((t) => ({ type: "tableHeader", content: [p(t)] })) },
            ...[0, 1].map(() => ({ type: "tableRow", content: [0, 1, 2].map(() => ({ type: "tableCell", content: [p()] })) })),
          ],
        },
      ],
    }),
  },
];

const today = () => new Date().toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** Crée une page à partir d'un modèle (fourni ou page modèle de l'utilisateur). */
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

export async function createFromTemplate(tpl: BuiltinTemplate | PageMeta, parentId: string | null = null) {
  const { upsertPage, openPage, fail } = useApp.getState();
  try {
    let doc: unknown;
    let title: string;
    let icon: string | null;
    if ("key" in tpl) {
      doc = tpl.doc();
      title = tpl.key === "journal" ? today().replace(/^./, (c) => c.toUpperCase()) : "";
      icon = tpl.icon;
    } else {
      const vars = templateVars();
      doc = fillDoc((await api.pageGetContent(tpl.id)).data, vars);
      title = fillText(tpl.title, vars);
      icon = tpl.icon;
    }
    // Un modèle garde son type (dessin, carte mentale) ; une base sert de page texte.
    const kind = "key" in tpl || tpl.kind === "database" ? "document" : tpl.kind;
    let page = await api.pageCreate(parentId, title, kind);
    await api.pageSaveContent(page.id, doc);
    if (icon) page = await api.pageSetIcon(page.id, icon);
    upsertPage(page);
    openPage(page.id);
  } catch (e) {
    fail(e);
  }
}
