// Traduction de l'interface. Le texte français du code sert de clé (comme gettext) :
// `t("Nouvelle page")` renvoie « New page » en anglais, et le français si la traduction manque.
// Changer de langue recharge la fenêtre : aucun composant n'a besoin de s'abonner.
import { EN } from "./en";

export type Lang = "fr" | "en";
export type LangPref = "system" | Lang;

const KEY = "carnet.lang";

export function langPref(): LangPref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "fr" || v === "en" ? v : "system";
  } catch {
    return "system";
  }
}

/** Langue du système : français si le système est en français, anglais sinon. */
export function resolveLang(pref: LangPref = langPref(), nav: readonly string[] = typeof navigator === "undefined" ? ["fr"] : navigator.languages ?? [navigator.language]): Lang {
  if (pref !== "system") return pref;
  return nav.some((l) => l.toLowerCase().startsWith("fr")) || !nav.length ? "fr" : "en";
}

let current: Lang = resolveLang();

export const lang = (): Lang => current;

/** Locale pour les dates et nombres (`toLocaleDateString`, `Intl`). */
export const locale = (): string => (current === "en" ? "en-GB" : "fr-FR");

/** Pour les tests : force une langue sans recharger. */
export function setLangForTests(l: Lang) {
  current = l;
}

export function setLangPref(p: LangPref) {
  try {
    if (p === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, p);
  } catch {
    /* préférence non gardée */
  }
  if (resolveLang(p) !== current) location.reload();
}

/** Texte traduit ; `{0}`, `{1}`… sont remplacés par les arguments. */
export function t(fr: string, ...args: (string | number)[]): string {
  const s = current === "en" ? (EN[fr] ?? fr) : fr;
  return args.length ? s.replace(/\{(\d+)\}/g, (m, i) => (args[+i] !== undefined ? String(args[+i]) : m)) : s;
}

/** Pluriel simple : `plural(n, "page", "pages")` (les deux formes passent par la traduction). */
export function plural(n: number, one: string, many: string): string {
  return t(n > 1 || (current === "en" && n === 0) ? many : one, n);
}
