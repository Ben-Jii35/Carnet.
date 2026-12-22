const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/**
 * L'indice est lisible sans mot de passe : on refuse seulement celui qui donne
 * le mot de passe en entier. Un mot en commun ou un début de phrase est permis.
 */
export function hintRevealsPassword(hint: string, password: string): boolean {
  const p = normalize(password);
  return p !== "" && normalize(hint).includes(p);
}
