/**
 * Enregistrement continu : chaque modification est envoyée après un court délai
 * sans frappe. `flushAll` force l'envoi immédiat (changement de page, fermeture).
 *
 * Un envoi qui échoue (disque plein, clé USB retirée…) reste en attente et repart tout seul :
 * rien n'est annoncé comme enregistré tant que le coffre ne l'a pas accepté.
 */
type Pending = { timer: ReturnType<typeof setTimeout>; run: () => Promise<unknown> };
export type SaveState = "saved" | "saving" | "failed";

const RETRY_MS = 5000;
const pending = new Map<string, Pending>();
const listeners = new Set<(state: SaveState) => void>();
/** Envois en cours, par clé : `flush` attend aussi leur fin. */
const running = new Map<string, Promise<void>>();
/** Dernière demande de chaque clé : un envoi dépassé ne doit pas revenir après un plus récent. */
const latest = new Map<string, number>();
/** Clés dont le dernier envoi a échoué, avec la raison. */
const failed = new Map<string, unknown>();
/** Contenu des pages en échec, pour le montrer si on rouvre la page avant qu'il soit écrit. */
const unsaved = new Map<string, unknown>();
let inFlight = 0;
let count = 0;

export function saveState(): SaveState {
  return failed.size ? "failed" : pending.size > 0 || inFlight > 0 ? "saving" : "saved";
}

function notify() {
  const s = saveState();
  listeners.forEach((l) => l(s));
}

export function onSavingChange(l: (state: SaveState) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

function execute(key: string): Promise<void> {
  const p = pending.get(key);
  if (!p) return running.get(key) ?? Promise.resolve();
  const done = send(key, p).finally(() => {
    if (running.get(key) === done) running.delete(key);
  });
  running.set(key, done);
  return done;
}

async function send(key: string, p: Pending) {
  clearTimeout(p.timer);
  pending.delete(key);
  const mine = latest.get(key);
  inFlight++;
  notify();
  try {
    await p.run();
    if (latest.get(key) === mine) {
      failed.delete(key);
      unsaved.delete(key);
    }
  } catch (e) {
    if (latest.get(key) === mine) {
      failed.set(key, e);
      pending.set(key, { run: p.run, timer: later(key, RETRY_MS) });
    }
    throw e;
  } finally {
    inFlight--;
    notify();
  }
}

// L'échec est gardé dans `failed` : le minuteur n'a personne à qui le dire.
const later = (key: string, delay: number) => setTimeout(() => void execute(key).catch(() => {}), delay);

/** Planifie `run` pour `key`, en remplaçant un envoi en attente pour la même clé. */
export function schedule(key: string, run: () => Promise<unknown>, delay = 500) {
  const prev = pending.get(key);
  if (prev) clearTimeout(prev.timer);
  latest.set(key, ++count);
  pending.set(key, { run, timer: later(key, delay) });
  notify();
}

/**
 * Planifie l'enregistrement d'une page. `read` donne son contenu au moment de l'envoi ; il est
 * gardé ensuite, car l'éditeur peut avoir disparu au nouvel essai.
 */
export function scheduleDoc(pageId: string, read: () => unknown, save: (doc: unknown) => Promise<unknown>, delay = 500) {
  let doc: { value: unknown } | null = null;
  const mine = count + 1;
  schedule(
    pageId,
    async () => {
      doc ??= { value: await read() };
      if (latest.get(pageId) === mine) unsaved.set(pageId, doc.value);
      await save(doc.value);
    },
    delay,
  );
}

/** Envoie tout de suite ce qui attend pour `key`. Rejette si l'écriture échoue. */
export function flush(key: string): Promise<void> {
  return execute(key);
}

/** Pages dont le titre tapé n'est pas encore écrit dans le coffre. */
export function unsavedTitles(): Set<string> {
  return new Set([...pending.keys(), ...running.keys()].filter((k) => k.startsWith("title:")).map((k) => k.slice(6)));
}

export async function flushAll(): Promise<void> {
  await Promise.all([...new Set([...pending.keys(), ...running.keys()])].map(execute));
}

/** Raison du dernier échec, ou `null` si tout est écrit. */
export function saveFailure(): unknown {
  return failed.size ? [...failed.values()][0] : null;
}

/** Contenu d'une page que le coffre n'a pas encore accepté. */
export function unsavedDoc(pageId: string): unknown {
  return failed.has(pageId) ? unsaved.get(pageId) : undefined;
}

/** Abandonne les modifications qui n'ont pas pu être écrites. */
export function dropUnsaved() {
  for (const key of failed.keys()) {
    const p = pending.get(key);
    if (p) clearTimeout(p.timer);
    pending.delete(key);
    unsaved.delete(key);
    latest.set(key, ++count);
  }
  failed.clear();
  notify();
}
