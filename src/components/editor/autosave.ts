/**
 * Enregistrement continu : chaque modification est envoyée après un court délai
 * sans frappe. `flushAll` force l'envoi immédiat (changement de page, fermeture).
 */
type Pending = { timer: ReturnType<typeof setTimeout>; run: () => Promise<void> };

const pending = new Map<string, Pending>();
const listeners = new Set<(saving: boolean) => void>();
let inFlight = 0;

function notify() {
  const saving = pending.size > 0 || inFlight > 0;
  listeners.forEach((l) => l(saving));
}

export function onSavingChange(l: (saving: boolean) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

async function execute(key: string) {
  const p = pending.get(key);
  if (!p) return;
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
  await Promise.all([...pending.keys()].map(execute));
}
