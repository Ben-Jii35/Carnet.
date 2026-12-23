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
/** Carte mentale ou dessin affiché : son contenu, et de quoi le remplacer (une étape de Ctrl Z). */
export interface LiveCanvas {
  get: () => unknown;
  set: (doc: unknown) => void;
}
const canvases = new Map<string, LiveCanvas>();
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

export const liveCanvas = (pageId: string): LiveCanvas | null => canvases.get(pageId) ?? null;

export function registerCanvas(pageId: string, canvas: LiveCanvas): () => void {
  canvases.set(pageId, canvas);
  opening.delete(pageId);
  changed();
  return () => {
    if (canvases.get(pageId) === canvas) canvases.delete(pageId);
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

/** Une seule écriture à la fois : `live` si la page est affichée, sinon `stored`, qui écrit dans le coffre. */
async function exclusive<T>(pageId: string, find: () => T | null, live: (shown: T) => Promise<void>, stored: () => Promise<void>): Promise<void> {
  for (;;) {
    // Avant la page affichée : une page qui se recharge (version restaurée) va la remplacer.
    if (opening.has(pageId)) {
      await new Promise<void>((r) => waiters.add(r));
      continue;
    }
    const shown = find();
    if (shown) return live(shown);
    if (!writing.has(pageId)) break;
    await writing.get(pageId)!.catch(() => {});
  }
  const job = (async () => {
    // Dernières frappes de la page quittée.
    await flush(pageId);
    await stored();
  })();
  writing.set(pageId, job);
  try {
    await job;
  } finally {
    writing.delete(pageId);
  }
}

/**
 * Exécute `change` sur la page : dans son éditeur si elle est affichée, sinon dans un éditeur
 * invisible dont le résultat est enregistré. `change` renvoie `false` s'il n'a rien modifié.
 */
export function editPage(pageId: string, change: (editor: Editor) => boolean): Promise<void> {
  return exclusive(
    pageId,
    () => liveEditor(pageId),
    async (live) => {
      if (change(live)) await flush(pageId);
    },
    async () => {
      const { data } = await api.pageGetContent(pageId);
      const editor = new Editor({ extensions: buildExtensions(), content: data as object });
      try {
        if (change(editor)) await api.pageSaveContent(pageId, editor.getJSON());
      } finally {
        editor.destroy();
      }
    },
  );
}

/** Même chose pour une carte mentale ou un dessin. `change` renvoie le nouveau contenu, ou `null`. */
export function editCanvas(pageId: string, change: (doc: unknown) => unknown): Promise<void> {
  return exclusive(
    pageId,
    () => liveCanvas(pageId),
    async (live) => {
      const next = change(live.get());
      if (next === null) return;
      live.set(next);
      await flush(pageId);
    },
    async () => {
      const next = change((await api.pageGetContent(pageId)).data);
      if (next !== null) await api.pageSaveContent(pageId, next as object);
    },
  );
}
