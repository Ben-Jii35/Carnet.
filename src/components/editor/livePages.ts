/**
 * Pages affichées, pour modifier une page sans savoir si elle est à l'écran (réponse de l'IA
 * arrivée après un changement de page). Une seule écriture à la fois : soit dans l'éditeur ouvert,
 * soit directement dans le coffre, pendant que l'ouverture de la page attend.
 */
import { Editor } from "@tiptap/core";
import { api } from "../../api";
import { flush } from "./autosave";
import { buildExtensions } from "./extensions";

const editors = new Map<string, Editor>();
const titles = new Map<string, (title: string) => void>();
/** Pages dont le contenu est en cours de lecture pour être affiché. */
const opening = new Map<string, symbol>();
const writing = new Map<string, Promise<unknown>>();
const waiters = new Set<() => void>();

const changed = () => {
  const all = [...waiters];
  waiters.clear();
  all.forEach((w) => w());
};

export function liveEditor(pageId: string): Editor | null {
  const e = editors.get(pageId);
  return e && !e.isDestroyed ? e : null;
}

export function registerEditor(pageId: string, editor: Editor): () => void {
  editors.set(pageId, editor);
  opening.delete(pageId);
  changed();
  return () => {
    if (editors.get(pageId) === editor) editors.delete(pageId);
    changed();
  };
}

/** Changement de titre par la page affichée (son champ garde un état local). */
export function registerTitle(pageId: string, rename: (title: string) => void): () => void {
  titles.set(pageId, rename);
  return () => {
    if (titles.get(pageId) === rename) titles.delete(pageId);
  };
}

export const liveRename = (pageId: string) => titles.get(pageId) ?? null;

/** Lit le contenu d'une page pour l'afficher, une fois finie une éventuelle écriture en arrière-plan. */
export function openContent<T>(pageId: string, read: () => Promise<T>): { content: Promise<T>; close: () => void } {
  const me = Symbol();
  let closed = false;
  const close = () => {
    if (opening.get(pageId) !== me) return;
    opening.delete(pageId);
    changed();
  };
  const content = (async () => {
    while (writing.has(pageId)) await writing.get(pageId)!.catch(() => {});
    opening.set(pageId, me);
    if (closed) close();
    return read();
  })();
  content.catch(close);
  return {
    content,
    close: () => {
      closed = true;
      close();
    },
  };
}

/**
 * Exécute `change` sur la page : dans son éditeur si elle est affichée, sinon dans un éditeur
 * invisible dont le résultat est enregistré. `change` renvoie `false` s'il n'a rien modifié.
 */
export async function editPage(pageId: string, change: (editor: Editor) => boolean): Promise<void> {
  for (;;) {
    // Avant l'éditeur affiché : une page qui se recharge (version restaurée) va le remplacer.
    if (opening.has(pageId)) {
      await new Promise<void>((r) => waiters.add(r));
      continue;
    }
    const live = liveEditor(pageId);
    if (live) {
      if (change(live)) await flush(pageId);
      return;
    }
    if (!writing.has(pageId)) break;
    await writing.get(pageId)!.catch(() => {});
  }
  const job = (async () => {
    // Dernières frappes de la page quittée.
    await flush(pageId);
    const { data } = await api.pageGetContent(pageId);
    const editor = new Editor({ extensions: buildExtensions(), content: data as object });
    try {
      if (change(editor)) await api.pageSaveContent(pageId, editor.getJSON());
    } finally {
      editor.destroy();
    }
  })();
  writing.set(pageId, job);
  try {
    await job;
  } finally {
    writing.delete(pageId);
  }
}
