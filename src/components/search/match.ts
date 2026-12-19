/** Normalise pour comparer sans accents ni casse. */
export const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Score de correspondance d'un libellé avec une requête (0 = aucune).
 * Début de libellé > début de mot > sous-chaîne > lettres dans l'ordre (« nvpg » → « Nouvelle page »).
 */
export function matchScore(label: string, query: string): number {
  const l = fold(label);
  const q = fold(query.trim());
  if (!q) return 1;
  if (l.startsWith(q)) return 100 - Math.min(l.length - q.length, 50) / 10;
  const words = q.split(/\s+/).filter(Boolean);
  if (words.every((w) => l.split(/[\s'’\-—:]+/).some((x) => x.startsWith(w)))) return 80;
  if (l.includes(q)) return 60;
  let i = 0;
  for (const c of l) if (c === q[i]) i++;
  return i === q.length ? 30 : 0;
}
