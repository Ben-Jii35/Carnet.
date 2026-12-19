import type { JSONContent } from "@tiptap/core";
import { api } from "../api";
import type { PageMeta } from "../api/types";
import { useApp } from "./app";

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
    title: "Journal du jour",
    icon: "📅",
    doc: () => ({
      type: "doc",
      content: [h(2, "Priorités"), tasks("", "", ""), h(2, "Notes"), p(), h(2, "Gratitude"), bullets("")],
    }),
  },
  {
    key: "reunion",
    title: "Compte rendu de réunion",
    icon: "🗣",
    doc: () => ({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: "Date : " }, { type: "text", text: new Date().toLocaleDateString("fr-FR") }] },
        { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: "Participants : " }] },
        h(2, "Ordre du jour"),
        bullets(""),
        h(2, "Décisions"),
        bullets(""),
        h(2, "Actions"),
        tasks(""),
      ],
    }),
  },
  {
    key: "projet",
    title: "Projet",
    icon: "🎯",
    doc: () => ({
      type: "doc",
      content: [
        { type: "callout", attrs: { variant: "note" }, content: [p("Objectif du projet en une phrase.")] },
        h(2, "Contexte"),
        p(),
        h(2, "Étapes"),
        tasks("", ""),
        h(2, "Ressources"),
        bullets(""),
      ],
    }),
  },
];

const today = () => new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** Crée une page à partir d'un modèle (fourni ou page modèle de l'utilisateur). */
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
      doc = (await api.pageGetContent(tpl.id)).data;
      title = tpl.title;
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
