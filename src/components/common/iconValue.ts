import { isIconName, type IconName } from "./Icon";

/**
 * L'icône d'une page est un texte : un emoji (« 📚 »), ou une icône au trait notée
 * `icon:nom` ou `icon:nom:#rrggbb`.
 */
export type ParsedIcon = { emoji: string } | { name: IconName; color: string | null };

export function parsePageIcon(s: string | null | undefined): ParsedIcon | null {
  if (!s) return null;
  if (!s.startsWith("icon:")) return { emoji: s };
  const m = /^icon:([A-Za-z0-9]+)(?::(#[0-9a-f]{6}))?$/i.exec(s);
  // Icône inconnue (coffre venu d'une version plus récente) : comme si la page n'en avait pas.
  return m && isIconName(m[1]) ? { name: m[1], color: m[2] ?? null } : null;
}

export const formatPageIcon = (name: IconName, color: string | null) => `icon:${name}${color ? `:${color}` : ""}`;

/** Préfixe pour les endroits en texte seul (listes déroulantes, graphe) : l'emoji, ou rien. */
export function iconText(s: string | null | undefined): string {
  const p = parsePageIcon(s);
  return p && "emoji" in p ? `${p.emoji} ` : "";
}
