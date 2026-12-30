import type { PageMeta } from "../api/types";

/** Le mot de passe commun parmi les éléments déverrouillés (`task_notes.rs`) : pages, bases, dossiers et notes de tâche. */
export const NOTES_LOCK = "task-notes";

type Lockable = Pick<PageMeta, "id" | "isLocked" | "sharedLock">;

/** Ce qui ouvre cette page : le mot de passe commun, ou le sien. */
export const lockKey = (p: Lockable) => (p.sharedLock ? NOTES_LOCK : p.id);

/** Lisible maintenant : jamais verrouillée, ou déverrouillée pour cette session. */
export const isOpen = (p: Lockable, unlocked: ReadonlySet<string>) => !p.isLocked || unlocked.has(lockKey(p));

/** Un dossier et une base se verrouillent avec tout ce qu'ils contiennent. */
export const isBox = (p: Pick<PageMeta, "kind">) => p.kind === "folder" || p.kind === "database";

/** `id` est-il dans un dossier ou une base verrouillés (ou en est-il un) ? */
export function inLockedBox(pages: PageMeta[], id: string | null): boolean {
  const byId = new Map(pages.map((p) => [p.id, p]));
  for (let p = id ? byId.get(id) : undefined, n = 0; p && n < 100; p = p.parentId ? byId.get(p.parentId) : undefined, n++) if (p.sharedLock && isBox(p)) return true;
  return false;
}
