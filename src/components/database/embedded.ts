import type { JSONContent } from "@tiptap/core";
import { api } from "../../api";
import type { Database } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { canvasImage } from "../editor/canvasImage";
import { applyView, cellText } from "./logic";
import { t } from "../../i18n";

// --- Plusieurs vues d'une même base à l'écran : un changement dans l'une recharge les autres. ---

const listeners = new Map<string, Set<() => void>>();

/** Appelle `reload` quand la base change ailleurs. Renvoie de quoi se désabonner. */
export function onDatabaseChange(id: string, reload: () => void): () => void {
  const set = listeners.get(id) ?? new Set();
  listeners.set(id, set.add(reload));
  return () => void set.delete(reload);
}

/** Signale un changement enregistré ; `source` l'affiche déjà. */
export function databaseChanged(id: string, source: () => void) {
  listeners.get(id)?.forEach((reload) => reload !== source && reload());
}

/** Un choix changé dans les propriétés de page touche plusieurs bases : tout ce qui est affiché se relit. */
export function allDatabasesChanged() {
  for (const set of listeners.values()) set.forEach((reload) => reload());
}

// --- Export d'une page : la base affichée y devient un tableau. ---

const text = (s: string): JSONContent[] => (s ? [{ type: "text", text: s }] : []);

/** Titre de la base et tableau de la vue, telle qu'affichée (filtres, tris, colonnes cachées). */
export function databaseTable(db: Database, viewId: string | null, titles: Map<string, string>): JSONContent[] {
  const live = { ...db, rows: db.rows.filter((r) => r.page.trashedAt === null) };
  const config = (db.views.find((v) => v.id === viewId) ?? db.views[0])?.config ?? {};
  const props = db.properties.filter((p) => !(config.hidden ?? []).includes(p.id));
  const row = (type: string, cells: string[]): JSONContent => ({
    type: "tableRow",
    content: cells.map((c) => ({ type, content: [{ type: "paragraph", content: text(c) }] })),
  });
  return [
    { type: "paragraph", content: [{ type: "text", text: displayTitle(db.page), marks: [{ type: "bold" }] }] },
    {
      type: "table",
      content: [
        row("tableHeader", [t("Nom"), ...props.map((p) => p.name)]),
        ...applyView(live, config, titles).map((r) => row("tableCell", [displayTitle(r.page), ...props.map((p) => cellText(live, r, p, titles))])),
      ],
    },
  ];
}

/**
 * Remplace les bases affichées dans un document par leur contenu, pour un fichier lisible hors de Carnet.
 * `images` : les dessins et cartes mentales y deviennent des images (sinon un lien vers leur page).
 */
export async function withDatabases(doc: unknown, images = false): Promise<JSONContent> {
  const { pages } = useApp.getState();
  const titles = new Map(pages.map((p) => [p.id, displayTitle(p)]));
  const walk = async (node: JSONContent): Promise<JSONContent[]> => {
    if (node.type === "databaseBlock") {
      const page = pages.find((p) => p.id === node.attrs?.pageId && p.trashedAt === null && !p.isLocked);
      return page ? databaseTable(await api.dbGet(page.id), node.attrs?.viewId ?? null, titles) : [];
    }
    if (images && node.type === "canvasBlock") {
      const page = pages.find((p) => p.id === node.attrs?.pageId && p.trashedAt === null && !p.isLocked);
      const src = page && (await canvasImage(page.id, node.attrs?.kind, displayTitle(page)).catch(() => null));
      return src ? [{ type: "image", attrs: { src, alt: displayTitle(page) } }] : [];
    }
    if (!node.content) return [node];
    return [{ ...node, content: (await Promise.all(node.content.map(walk))).flat() }];
  };
  return (await walk((doc ?? { type: "doc", content: [] }) as JSONContent))[0];
}
