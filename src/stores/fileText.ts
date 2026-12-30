import { api } from "../api";

/** Le temps que Carnet finisse de s'ouvrir. */
const START = 4000;
const PAUSE = 60;

/**
 * Documents joints avant la version 1.6 : lus un par un en arrière-plan, une seule fois, pour que la
 * recherche les trouve. Renvoie la fonction d'arrêt.
 */
export function readOldFiles(): () => void {
  let stopped = false;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  void (async () => {
    await wait(START);
    // Une erreur (coffre fermé entre-temps…) arrête là : la suite se fera au prochain lancement.
    while (!stopped && (await api.filesReadNext().catch(() => false))) await wait(PAUSE);
  })();
  return () => {
    stopped = true;
  };
}
