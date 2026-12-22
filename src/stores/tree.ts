import type { PageMeta } from "../api/types";
import { t } from "../i18n";

export interface TreeNode {
  page: PageMeta;
  children: TreeNode[];
}

/** Construit l'arbre des pages vivantes, trié par position. */
export function buildTree(pages: PageMeta[]): TreeNode[] {
  const kinds = new Map(pages.map((p) => [p.id, p.kind]));
  // Les lignes d'une base de données s'affichent dans ses vues, pas dans l'arbre.
  const alive = pages.filter((p) => p.trashedAt === null && !p.isTemplate && (!p.parentId || kinds.get(p.parentId) !== "database"));
  const byParent = new Map<string | null, PageMeta[]>();
  const ids = new Set(alive.map((p) => p.id));
  for (const p of alive) {
    // Une page dont le parent n'est pas vivant s'affiche à la racine.
    const key = p.parentId && ids.has(p.parentId) ? p.parentId : null;
    const list = byParent.get(key) ?? [];
    list.push(p);
    byParent.set(key, list);
  }
  const make = (parent: string | null): TreeNode[] =>
    (byParent.get(parent) ?? [])
      .sort((a, b) => a.position - b.position)
      .map((page) => ({ page, children: make(page.id) }));
  return make(null);
}

/** Chaîne des ancêtres (de la racine au parent direct). */
export function ancestors(pages: PageMeta[], id: string): PageMeta[] {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const out: PageMeta[] = [];
  let cur = byId.get(id)?.parentId ?? null;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const p = byId.get(cur);
    if (!p) break;
    out.unshift(p);
    cur = p.parentId;
  }
  return out;
}

/** Vrai si `candidate` est `id` ou l'un de ses descendants. */
export function isSelfOrDescendant(pages: PageMeta[], id: string, candidate: string): boolean {
  return candidate === id || ancestors(pages, candidate).some((p) => p.id === id);
}

/** Garde les pages vivantes de `ids`, dans l'ordre de l'arbre, sans celles rangées dans une autre de la liste. */
export function topmost(pages: PageMeta[], ids: string[]): string[] {
  const wanted = new Set(ids);
  const out: string[] = [];
  const walk = (nodes: TreeNode[]) => {
    for (const n of nodes) {
      if (wanted.has(n.page.id)) out.push(n.page.id);
      else walk(n.children);
    }
  };
  walk(buildTree(pages));
  return out;
}

export function displayTitle(p: Pick<PageMeta, "title"> | undefined): string {
  return p?.title.trim() || t("Sans titre");
}
