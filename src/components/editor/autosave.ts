/**
 * Enregistrement continu : chaque modification est envoyée après un court délai
 * sans frappe. `flushAll` force l'envoi immédiat (changement de page, fermeture).
 */
type Pending = { timer: ReturnType<typeof setTimeout>; run: () => Promise<void> };

const pending = new Map<string, Pending>();
const listeners = new Set<(saving: boolean) => void>();
/** Envois en cours, par clé : `flush` attend aussi leur fin. */
const running = new Map<string, Promise<void>>();
let inFlight = 0;

function notify() {
  const saving = pending.size > 0 || inFlight > 0;
  listeners.forEach((l) => l(saving));
}

export function onSavingChange(l: (saving: boolean) => void): () => void {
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
  inFlight++;
  notify();
  try {
    await p.run();
  } finally {
    inFlight--;
    notify();
  }
}

/** Planifie `run` pour `key`, en remplaçant un envoi en attente pour la même clé. */
export function schedule(key: string, run: () => Promise<void>, delay = 500) {
  const prev = pending.get(key);
  if (prev) clearTimeout(prev.timer);
  pending.set(key, { run, timer: setTimeout(() => void execute(key), delay) });
  notify();
}

export function flush(key: string): Promise<void> {
  return execute(key);
}

export async function flushAll(): Promise<void> {
  await Promise.all([...new Set([...pending.keys(), ...running.keys()])].map(execute));
}
