import { t as tl } from "../../i18n";
/** Emojis proposés pour les icônes de pages, par groupe, avec mots-clés français pour la recherche. */
export const EMOJI_GROUPS: { name: string; items: [string, string][] }[] = [
  {
    name: tl("Travail"),
    items: [
      ["📄", "page document"], ["📝", "note memo ecrire"], ["📒", "carnet cahier"], ["📓", "journal cahier"], ["📚", "livres lecture"],
      ["📖", "livre lecture"], ["💡", "idee ampoule"], ["✅", "fait valide tache"], ["📌", "epingle important"], ["🎯", "objectif cible"],
      ["🚀", "projet lancement fusee"], ["🧠", "cerveau reflexion"], ["🗂", "classeur dossier"], ["📁", "dossier"], ["📅", "calendrier date"],
      ["🗓", "agenda semaine"], ["💼", "travail boulot mallette"], ["📊", "graphique stats"], ["📈", "croissance hausse"], ["🧾", "facture recu"],
      ["💰", "argent budget"], ["💶", "euro argent"], ["🔑", "cle mot de passe"], ["🔒", "verrou secret"], ["📎", "trombone piece jointe"],
      ["✏️", "crayon brouillon"], ["🖊", "stylo"], ["📮", "courrier"], ["📧", "email mail"], ["☎️", "telephone appel"],
      ["🗣", "reunion parole"], ["🤝", "accord client"], ["⏰", "reveil rappel"], ["⏳", "attente sablier"], ["🧪", "test experience"],
      ["🔬", "science recherche"], ["💻", "ordinateur code"], ["🖥", "ecran"], ["⌨️", "clavier"], ["🐛", "bug"], ["⚙️", "reglages parametres"],
    ],
  },
  {
    name: tl("Vie"),
    items: [
      ["🏠", "maison"], ["🛒", "courses"], ["🍳", "cuisine"], ["🍲", "recette plat"], ["🥗", "salade sante"], ["☕", "cafe"],
      ["🍷", "vin"], ["🎂", "anniversaire gateau"], ["🎁", "cadeau"], ["🎉", "fete"], ["👶", "bebe enfant"], ["👨‍👩‍👧", "famille"],
      ["❤️", "amour coeur"], ["💪", "sport muscle"], ["🏃", "course sport"], ["🧘", "yoga meditation"], ["😴", "sommeil"], ["💊", "sante medicament"],
      ["🩺", "medecin"], ["🐶", "chien animal"], ["🐱", "chat animal"], ["🌱", "plante jardin"], ["🌻", "fleur"], ["🧹", "menage"],
      ["🔧", "bricolage outil"], ["🚗", "voiture"], ["🚲", "velo"], ["🛠", "reparation"],
    ],
  },
  {
    name: tl("Loisirs"),
    items: [
      ["✈️", "voyage avion"], ["🗺", "carte voyage"], ["🏖", "plage vacances"], ["⛰", "montagne"], ["🏕", "camping"], ["🗾", "japon"],
      ["🎵", "musique"], ["🎸", "guitare"], ["🎧", "ecouter podcast"], ["🎬", "film cinema"], ["📺", "serie tele"], ["🎮", "jeu video"],
      ["🎲", "jeu de societe"], ["🎨", "art dessin peinture"], ["📷", "photo"], ["🧩", "puzzle"], ["⚽", "foot"], ["🎾", "tennis"],
      ["🏀", "basket"], ["♟", "echecs"], ["🪐", "espace science fiction"], ["🌌", "galaxie"], ["🏜", "desert"], ["🌍", "monde terre"],
    ],
  },
  {
    name: tl("Symboles"),
    items: [
      ["⭐", "etoile favori"], ["🔥", "feu urgent"], ["⚡", "eclair rapide"], ["❗", "important"], ["❓", "question"], ["⚠️", "attention"],
      ["✨", "magie nouveau"], ["🌈", "arc en ciel"], ["☀️", "soleil"], ["🌙", "lune nuit"], ["❄️", "hiver neige"], ["🍂", "automne"],
      ["🔴", "rouge"], ["🟠", "orange"], ["🟡", "jaune"], ["🟢", "vert"], ["🔵", "bleu"], ["🟣", "violet"], ["⚫", "noir"], ["⚪", "blanc"],
      ["♻️", "recyclage"], ["🏷", "etiquette tag"], ["🔗", "lien"], ["🧭", "boussole direction"],
    ],
  },
];

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Emojis dont un mot-clé commence par la recherche (accents ignorés). */
export function searchEmojis(q: string): string[] {
  const f = fold(q.trim());
  if (!f) return [];
  const out: string[] = [];
  for (const g of EMOJI_GROUPS) for (const [e, k] of g.items) if (k.split(" ").some((w) => w.startsWith(f)) && !out.includes(e)) out.push(e);
  return out;
}

/** Vrai si la chaîne est un seul emoji (saisi ou collé tel quel). */
export function isSingleEmoji(s: string): boolean {
  const t = s.trim();
  if (!t || t.length > 16) return false;
  const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const parts = [...seg.segment(t)];
  return parts.length === 1 && /\p{Extended_Pictographic}/u.test(t);
}
