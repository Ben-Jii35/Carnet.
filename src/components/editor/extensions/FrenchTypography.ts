import { Extension, InputRule } from "@tiptap/core";

const NBSP = "\u00A0";
const NNBSP = "\u202F"; // espace fine insécable

/** Remplacements typographiques à la frappe, à appliquer sur la fin du texte saisi. */
export const FRENCH_RULES: { find: RegExp; replace: string }[] = [
  { find: /--$/, replace: "—" },
  { find: /\.\.\.$/, replace: "…" },
  { find: /<<$/, replace: `«${NBSP}` },
  { find: />>$/, replace: `${NBSP}»` },
  // Guillemet droit : ouvrant en début de mot, fermant sinon.
  { find: /(^|[\s([{\u00A0\u2014])"$/, replace: `$1«${NBSP}` },
  { find: /"$/, replace: `${NBSP}»` },
  // Espace avant ? ! ; (fine insécable) et : (insécable) : la ponctuation ne part plus seule à la ligne.
  { find: /(\S) ([?!;])$/, replace: `$1${NNBSP}$2` },
  { find: /(\S) :$/, replace: `$1${NBSP}:` },
];

/** Applique la première règle qui correspond (sert aux tests et à l'éditeur). */
export function applyFrench(text: string): string | null {
  for (const r of FRENCH_RULES) if (r.find.test(text)) return text.replace(r.find, r.replace);
  return null;
}

/**
 * Typographie française à la frappe : « guillemets », tiret cadratin, points de suspension,
 * espaces insécables avant la ponctuation double. Retour arrière juste après annule le remplacement.
 * Rien ne change dans le code (blocs et code en ligne).
 */
export const FrenchTypography = Extension.create<{ enabled: () => boolean }>({
  name: "frenchTypography",
  addOptions() {
    return { enabled: () => true };
  },
  addInputRules() {
    const enabled = this.options.enabled;
    return FRENCH_RULES.map(
      (r) =>
        new InputRule({
          find: r.find,
          handler: ({ state, range, match }) => {
            if (!enabled()) return null;
            const replaced = match[0].replace(r.find, r.replace);
            state.tr.insertText(replaced, range.from, range.to);
          },
        }),
    );
  },
});
