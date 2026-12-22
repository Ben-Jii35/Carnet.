/** Appelle `run` toutes les 30 s, même fenêtre cachée (réveil envoyé par le cœur). */
export function onBackgroundTick(run: () => void): () => void {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return () => {};
  const un = import("@tauri-apps/api/event").then(({ listen }) => listen("background-tick", run));
  return () => void un.then((f) => f());
}
