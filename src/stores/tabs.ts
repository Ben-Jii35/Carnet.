// Onglets et page ouverte à côté. Un seul onglet et pas de page à côté : rien ne s'affiche en plus.
// L'onglet montré vit dans le store de l'application (`view`, `back`, `forward`) ; les autres attendent ici.
import type { PageMeta } from "../api/types";
import type { View } from "./app";

export interface Tab {
  id: number;
  view: View;
  back: View[];
  forward: View[];
  /** Hauteur de défilement quand on l'a quitté. */
  scroll: number;
}

/** Page ouverte à droite, avec son propre « Précédent ». */
export interface Side {
  id: string;
  back: string[];
}

export type Pane = "main" | "side";

let seq = 0;
export const newTab = (view: View): Tab => ({ id: ++seq, view, back: [], forward: [], scroll: 0 });

/** Onglet à montrer quand `id` se ferme : le suivant, sinon le précédent. */
export function neighbour(tabs: Tab[], id: number): Tab | undefined {
  const at = tabs.findIndex((x) => x.id === id);
  return tabs[at + 1] ?? tabs[at - 1];
}

/** Place un onglet avant un autre (`null` : à la fin). */
export function moveTab(tabs: Tab[], id: number, before: number | null): Tab[] {
  const moved = tabs.find((x) => x.id === id);
  if (!moved || id === before) return tabs;
  const rest = tabs.filter((x) => x.id !== id);
  const at = before === null ? rest.length : rest.findIndex((x) => x.id === before);
  return at < 0 ? tabs : [...rest.slice(0, at), moved, ...rest.slice(at)];
}

const key = (vaultId: string) => `carnet.tabs.${vaultId}`;

/** Onglets gardés d'une fois sur l'autre : seulement des pages, et seulement s'il y en a plusieurs. */
export function saveTabs(vaultId: string, tabs: Tab[], active: number) {
  const pages = tabs.filter((x) => x.view.kind === "page");
  try {
    if (pages.length < 2) localStorage.removeItem(key(vaultId));
    else localStorage.setItem(key(vaultId), JSON.stringify({ pages: pages.map((x) => (x.view as { id: string }).id), active: pages.findIndex((x) => x.id === active) }));
  } catch {
    /* stockage indisponible : les onglets restent pour la session */
  }
}

export function readTabs(vaultId: string, pages: PageMeta[]): { tabs: Tab[]; active: number } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key(vaultId)) ?? "null") as { pages: string[]; active: number } | null;
    const wanted = saved?.pages[saved.active];
    const tabs = (saved?.pages ?? []).filter((id) => pages.some((p) => p.id === id && p.trashedAt === null)).map((id) => newTab({ kind: "page", id }));
    if (tabs.length < 2) return null;
    return { tabs, active: (tabs.find((x) => (x.view as { id: string }).id === wanted) ?? tabs[0]).id };
  } catch {
    return null;
  }
}
