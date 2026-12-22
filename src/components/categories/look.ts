// Apparence des catégories et des propriétés : icône et couleur, automatiques ou choisies.
import type { Category, PageProperty, PagePropertyType } from "../../api/types";
import { t } from "../../i18n";
import { isIconName, type IconName } from "../common/Icon";

/** Même palette que `COLORS` (src-tauri/src/categories.rs). */
export const LOOK_COLORS = ["#d9730d", "#2f7fc1", "#448361", "#9065b0", "#c14c8a", "#c94335", "#c29a0c", "#1f8f8f", "#5b64c8", "#9a6b4f", "#6f8a2b", "#787774"];

/** Couleurs des choix d'une propriété (classes `tag-*`). */
export const CHOICE_COLORS = ["gray", "blue", "green", "orange", "purple", "pink", "red", "yellow", "brown"];

/** Icônes proposées dans le sélecteur. */
export const LOOK_ICONS: IconName[] = [
  "tag", "star", "heart", "flag", "progress", "target", "bulb", "check", "bell", "clock", "calendar", "hash",
  "briefcase", "folder", "archive", "list", "board", "rocket", "tool", "code", "book", "graduation", "pen", "text",
  "user", "users", "home", "paw", "gift", "phone", "mail", "link", "globe", "pin", "plane", "car",
  "wallet", "cart", "utensils", "coffee", "dumbbell", "health", "leaf", "sun", "music", "film", "camera", "gamepad",
];

const TYPE_ICONS: Record<PagePropertyType, IconName> = { text: "text", number: "hash", date: "calendar", checkbox: "checkbox", url: "link", select: "list" };

export const typeIcon = (type: PagePropertyType): IconName => TYPE_ICONS[type];

// Débuts de mots, sans accents, en français et en anglais. Le premier trouvé gagne.
const GUESSES: [RegExp, IconName][] = [
  [/\b(statut|status|etat|avancement|progress)/, "progress"],
  [/\b(priorit|urgen|importan)/, "flag"],
  [/\b(echeance|deadline|due|date|jour|agenda|planning)/, "calendar"],
  [/\b(heure|duree|temps|time|duration|rappel)/, "clock"],
  [/\b(responsable|auteur|assign|owner|author|contact|client|qui$)/, "user"],
  [/\b(famille|family|equipe|team|amis|friends|reunion|meeting|gens|people)/, "users"],
  [/\b(travail|boulot|work|job|pro$|bureau|entreprise|business|office)/, "briefcase"],
  [/\b(perso|personal|moi$|prive|private)/, "heart"],
  [/\b(maison|home|house|appart|logement)/, "home"],
  [/\b(projet|project|lancement|launch|startup)/, "rocket"],
  [/\b(idee|idea|inspiration|brainstorm)/, "bulb"],
  [/\b(objectif|goal|target|but$)/, "target"],
  [/\b(finance|argent|budget|banque|bank|money|compta|facture|invoice|prix|price|cout|cost|impot|tax)/, "wallet"],
  [/\b(courses|achat|shopping|boutique|shop|commande)/, "cart"],
  [/\b(etude|ecole|cours$|school|study|studies|formation|fac$|universit|examen)/, "graduation"],
  [/\b(livre|lecture|book|reading|roman|biblio)/, "book"],
  [/\b(sante|health|medec|docteur|doctor)/, "health"],
  [/\b(sport|muscu|gym|fitness|entrainement|training|course a pied)/, "dumbbell"],
  [/\b(voyage|vacances|travel|trip|holiday|vol$)/, "plane"],
  [/\b(recette|cuisine|repas|recipe|cooking|food|restaurant)/, "utensils"],
  [/\b(musique|music|chanson|song|concert)/, "music"],
  [/\b(film|cinema|serie|movie|video)/, "film"],
  [/\b(photo|camera)/, "camera"],
  [/\b(jeu|jeux|game|gaming)/, "gamepad"],
  [/\b(voiture|car$|auto$|garage)/, "car"],
  [/\b(jardin|nature|garden|plante|plant|ecolog)/, "leaf"],
  [/\b(animal|animaux|chat$|chien|cat$|dog|pet)/, "paw"],
  [/\b(cadeau|anniversaire|gift|birthday|noel)/, "gift"],
  [/\b(code|dev|informatique|programm|software|bug)/, "code"],
  [/\b(bricolage|travaux|diy|reparation|outil|tool)/, "tool"],
  [/\b(telephone|phone|appel|call)/, "phone"],
  [/\b(mail|email|courriel|message)/, "mail"],
  [/\b(lieu|adresse|ville|place|address|city|location)/, "pin"],
  [/\b(lien|url|site|link|web)/, "link"],
  [/\b(note|avis|rating|favori|score)/, "star"],
  [/\b(type|categorie|category|tag|etiquette|genre)/, "tag"],
  [/\b(archive|ancien)/, "archive"],
];

/** Icône déduite du nom, ou `null` si rien ne correspond. */
export function guessIcon(name: string): IconName | null {
  const n = name.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  return GUESSES.find(([re]) => re.test(n))?.[1] ?? null;
}

export function categoryIcon(c: Pick<Category, "name" | "icon">): IconName {
  return isIconName(c.icon) ? c.icon : (guessIcon(c.name) ?? "tag");
}

export function propertyIcon(p: { name: string; type: PagePropertyType; options?: PageProperty["options"] }): IconName {
  const own = p.options?.icon;
  return isIconName(own) ? own : (guessIcon(p.name) ?? typeIcon(p.type));
}

/** Couleur d'une propriété ; celles créées avant les couleurs en reçoivent une, stable. */
export function propertyColor(p: Pick<PageProperty, "id" | "options">): string {
  if (p.options.color) return p.options.color;
  let h = 0;
  for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LOOK_COLORS[h % LOOK_COLORS.length];
}

/** Couleur automatique : la moins utilisée de la palette, dans l'ordre. */
export function autoColor(used: string[]): string {
  const count = (c: string) => used.filter((u) => u.toLowerCase() === c).length;
  return LOOK_COLORS.reduce((best, c) => (count(c) < count(best) ? c : best));
}

export interface Classics {
  categories: { name: string; color: string; icon: IconName }[];
  properties: { name: string; type: PagePropertyType; options: PageProperty["options"] }[];
}

/** Catégories et propriétés créées par défaut dans chaque coffre. */
export function classics(): Classics {
  const choices = (...list: [string, string][]) => list.map(([name, color]) => ({ id: crypto.randomUUID(), name, color }));
  return {
    categories: [
      { name: t("Travail"), color: "#2f7fc1", icon: "briefcase" },
      { name: t("Perso"), color: "#c14c8a", icon: "heart" },
      { name: t("Projets"), color: "#d9730d", icon: "rocket" },
      { name: t("Idées"), color: "#c29a0c", icon: "bulb" },
      { name: t("Famille"), color: "#448361", icon: "users" },
      { name: t("Finances"), color: "#1f8f8f", icon: "wallet" },
    ],
    properties: [
      {
        name: t("Statut"),
        type: "select",
        options: { icon: "progress", color: "#2f7fc1", choices: choices([t("À faire"), "gray"], [t("En cours"), "blue"], [t("En attente"), "orange"], [t("Terminé"), "green"]) },
      },
      {
        name: t("Priorité"),
        type: "select",
        options: { icon: "flag", color: "#c94335", choices: choices([t("Basse"), "gray"], [t("Moyenne"), "yellow"], [t("Haute"), "orange"], [t("Urgente"), "red"]) },
      },
      { name: t("Échéance"), type: "date", options: { icon: "calendar", color: "#d9730d" } },
      {
        name: t("Type"),
        type: "select",
        options: { icon: "tag", color: "#9065b0", choices: choices([t("Note"), "gray"], [t("Projet"), "orange"], [t("Réunion"), "blue"], [t("Idée"), "yellow"], [t("Référence"), "purple"]) },
      },
      { name: t("Responsable"), type: "text", options: { icon: "user", color: "#448361" } },
      { name: t("Lien"), type: "url", options: { icon: "link", color: "#1f8f8f" } },
    ],
  };
}
