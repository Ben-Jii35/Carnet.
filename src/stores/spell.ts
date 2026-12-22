import { create } from "zustand";
import { api } from "../api";
import { useApp } from "./app";
import { usePrefs } from "./prefs";

/** Mots ignorés jusqu'à la fermeture de Carnet, et numéro de version du verdict des mots. */
export const useSpell = create<{ ignored: Set<string>; revision: number }>(() => ({ ignored: new Set(), revision: 0 }));

/** Verdict déjà connu de chaque mot : vrai = mal orthographié. */
let verdicts = new Map<string, boolean>();

function forget() {
  verdicts = new Map();
  useSpell.setState((s) => ({ revision: s.revision + 1 }));
}

usePrefs.subscribe((st, prev) => {
  if (st.spellcheck !== prev.spellcheck || st.spellLangs !== prev.spellLangs) forget();
});

/** Dictionnaires de Carnet à appliquer ; vide si le correcteur est coupé ou laissé au système. */
export const activeSpellLangs = () => {
  const { spellcheck, spellLangs } = usePrefs.getState();
  return spellcheck ? spellLangs : [];
};

/** Valeur de l'attribut `spellcheck` : le correcteur du système se tait quand Carnet corrige lui-même. */
export const nativeSpellcheck = () => {
  const { spellcheck, spellLangs } = usePrefs.getState();
  return String(spellcheck && !spellLangs.length);
};

export const isMisspelled = (word: string) => verdicts.get(word) === true && !useSpell.getState().ignored.has(word.toLowerCase());

/** Fait vérifier les mots encore inconnus. */
export async function checkWords(words: Iterable<string>): Promise<void> {
  const langs = activeSpellLangs();
  const cache = verdicts;
  const unknown = [...new Set(words)].filter((w) => !cache.has(w));
  if (!langs.length || !unknown.length) return;
  const bad = new Set(await api.spellCheck(langs, unknown));
  // Si les réglages ont changé entre-temps, `cache` n'est plus la table en service.
  for (const w of unknown) cache.set(w, bad.has(w));
}

export function ignoreWord(word: string) {
  useSpell.setState((s) => ({ ignored: new Set(s.ignored).add(word.toLowerCase()), revision: s.revision + 1 }));
}

async function updateWords(change: Promise<string[]>) {
  try {
    const spellWords = await change;
    useApp.setState((s) => ({ config: { ...s.config, spellWords } }));
    forget();
  } catch (e) {
    useApp.getState().fail(e);
  }
}

export const addWord = (word: string) => updateWords(api.spellWordAdd(word));
export const removeWord = (word: string) => updateWords(api.spellWordRemove(word));
