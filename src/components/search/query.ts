// Ce que l'utilisateur cherche : des mots, des expressions exactes entre guillemets, et des mots à exclure
// (« -brouillon »). Même lecture que `build_query` dans `search.rs`, pour les titres, tâches et événements.
import { fold } from "./match";

export interface Query {
  words: string[];
  phrases: string[];
  excluded: string[];
}

const TOKEN = /(^|\s)(-?)(?:"([^"]+)"|«\s*([^»]+?)\s*»|“([^”]+)”|(\S+))/g;

export function parseQuery(input: string): Query {
  const q: Query = { words: [], phrases: [], excluded: [] };
  for (const [, , minus, a, b, c, word] of input.matchAll(TOKEN)) {
    const phrase = (a ?? b ?? c)?.trim();
    const text = (phrase ?? word).replace(/["«»“”]/g, "").trim();
    if (!/[\p{L}\p{N}]/u.test(text)) continue;
    if (minus && !/^-/.test(text)) q.excluded.push(text);
    else (phrase ? q.phrases : q.words).push(text);
  }
  // Rien d'autre que des exclusions (« -12 ») : c'est cela qu'on cherche.
  if (!q.words.length && !q.phrases.length) return { words: q.excluded, phrases: [], excluded: [] };
  return q;
}

/** Texte à chercher, sans les signes : pour les listes qui comparent simplement des mots. */
export const plainQuery = (q: Query) => [...q.phrases, ...q.words].join(" ");

/** Ce que la barre « Rechercher dans la page » doit trouver : l'expression exacte s'il y en a une. */
export const findText = (q: Query) => q.phrases[0] ?? q.words.join(" ");

/** Le texte contient les expressions exactes et aucun mot exclu. Les mots simples sont jugés ailleurs. */
export function allows(q: Query, text: string): boolean {
  if (!q.phrases.length && !q.excluded.length) return true;
  const t = fold(text);
  return q.phrases.every((p) => t.includes(fold(p))) && !q.excluded.some((x) => t.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(fold(x))) || (/\s/.test(x) && t.includes(fold(x))));
}
