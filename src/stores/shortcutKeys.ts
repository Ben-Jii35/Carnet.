// Raccourcis en vigueur dans la fenêtre : écoute du clavier et libellés (« Rechercher (Ctrl K) »).
import { useEffect, useRef } from "react";
import { usePrefs } from "./prefs";
import { actionFor, type Bindings, comboKeys, comboOf, resolveBindings, type ShortcutId, type ShortcutOverrides } from "./shortcuts";

let cache: { from: ShortcutOverrides; to: Bindings } | null = null;

export function currentBindings(): Bindings {
  const from = usePrefs.getState().shortcuts;
  if (cache?.from !== from) cache = { from, to: resolveBindings(from) };
  return cache.to;
}

/** « Ctrl Maj J », ou undefined si l'action n'a pas de raccourci. */
export function shortcutLabel(id: ShortcutId): string | undefined {
  const c = currentBindings()[id];
  return c ? comboKeys(c).join(" ") : undefined;
}

/** Ajoute le raccourci en vigueur à un libellé : « Rechercher (Ctrl K) ». */
export function withShortcut(label: string, id: ShortcutId): string {
  const s = shortcutLabel(id);
  return s ? `${label} (${s})` : label;
}

let recording = false;
/** Pendant la saisie d'un nouveau raccourci, aucun ne se déclenche. */
export function setRecording(on: boolean) {
  recording = on;
}

/** Une action renvoie `false` quand elle ne s'applique pas : la touche suit alors son cours normal. */
export type ShortcutHandlers = Partial<Record<ShortcutId, () => unknown>>;

/** Écoute les raccourcis de la fenêtre, avant l'éditeur : un raccourci choisi l'emporte sur les siens. */
export function useShortcuts(handlers: ShortcutHandlers, fallback?: (combo: string) => ShortcutId | null) {
  const ref = useRef({ handlers, fallback });
  useEffect(() => {
    ref.current = { handlers, fallback };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (recording) return;
      const combo = comboOf(e);
      if (!combo) return;
      const id = actionFor(currentBindings(), combo) ?? ref.current.fallback?.(combo);
      const run = id && ref.current.handlers[id];
      if (!run || run() === false) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}
