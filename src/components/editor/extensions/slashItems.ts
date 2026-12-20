import type { Editor, Range } from "@tiptap/core";
import { askText } from "../../common/prompt";
import type { EditorHooks } from "./index";

export interface SlashItem {
  title: string;
  hint: string;
  icon: string;
  keywords: string[];
  run: (editor: Editor, range: Range) => void;
}

async function askEmbed(editor: Editor) {
  const url = await askText({ title: "Intégrer une page web", label: "Adresse (YouTube, Vimeo, carte, site…)", placeholder: "https://" });
  if (url && !editor.chain().focus().setEmbed(url).run()) {
    const { useApp } = await import("../../../stores/app");
    useApp.getState().toast("Adresse invalide", "error");
  }
}

async function askMath(editor: Editor, block: boolean) {
  const latex = await askText({
    title: block ? "Équation" : "Équation en ligne",
    label: "LaTeX",
    placeholder: "E = mc^2",
    multiline: block,
    confirmLabel: "Insérer",
  });
  if (!latex?.trim()) return;
  const c = editor.chain().focus();
  (block ? c.insertBlockMath({ latex }) : c.insertInlineMath({ latex })).run();
}

/** Date longue en français, ex. « samedi 20 décembre 2026 ». */
export function longDate(d: Date): string {
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** Catalogue des blocs insérables avec « / ». */
export function slashItems(hooks: EditorHooks): SlashItem[] {
  const chain = (e: Editor, r: Range) => e.chain().focus().deleteRange(r);
  return [
    { title: "Texte", hint: "Paragraphe simple", icon: "¶", keywords: ["texte", "paragraphe", "text"],
      run: (e, r) => chain(e, r).setParagraph().run() },
    { title: "Titre 1", hint: "Grand titre  ( # )", icon: "H1", keywords: ["titre", "h1", "heading"],
      run: (e, r) => chain(e, r).setHeading({ level: 1 }).run() },
    { title: "Titre 2", hint: "Titre moyen  ( ## )", icon: "H2", keywords: ["titre", "h2", "heading"],
      run: (e, r) => chain(e, r).setHeading({ level: 2 }).run() },
    { title: "Titre 3", hint: "Petit titre  ( ### )", icon: "H3", keywords: ["titre", "h3", "heading"],
      run: (e, r) => chain(e, r).setHeading({ level: 3 }).run() },
    { title: "Liste à puces", hint: "( - )", icon: "•", keywords: ["liste", "puces", "bullet", "ul"],
      run: (e, r) => chain(e, r).toggleBulletList().run() },
    { title: "Liste numérotée", hint: "( 1. )", icon: "1.", keywords: ["liste", "numero", "ordered", "ol"],
      run: (e, r) => chain(e, r).toggleOrderedList().run() },
    { title: "Cases à cocher", hint: "Liste de tâches  ( [ ] )", icon: "☐", keywords: ["tache", "case", "todo", "check"],
      run: (e, r) => chain(e, r).toggleTaskList().run() },
    { title: "Bloc dépliable", hint: "Contenu masqué sous un titre", icon: "▸", keywords: ["toggle", "deplier", "details", "replier"],
      run: (e, r) => chain(e, r).setDetails().updateAttributes("details", { open: true }).run() },
    { title: "Encadré", hint: "Note, conseil, attention", icon: "!", keywords: ["callout", "encadre", "note", "alerte"],
      run: (e, r) => chain(e, r).setCallout().run() },
    { title: "Citation", hint: "( > )", icon: "“", keywords: ["citation", "quote"],
      run: (e, r) => chain(e, r).toggleBlockquote().run() },
    { title: "Code", hint: "Bloc de code coloré  ( ``` )", icon: "{}", keywords: ["code", "programme"],
      run: (e, r) => chain(e, r).toggleCodeBlock().run() },
    { title: "Tableau", hint: "3 × 3 avec en-tête", icon: "▦", keywords: ["tableau", "table", "grille"],
      run: (e, r) => chain(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { title: "Table des matières", hint: "Titres de la page, cliquables", icon: "≡", keywords: ["table", "matieres", "sommaire", "toc", "plan"],
      run: (e, r) => chain(e, r).insertTableOfContents().run() },
    { title: "Séparateur", hint: "( --- )", icon: "—", keywords: ["separateur", "ligne", "hr", "divider"],
      run: (e, r) => chain(e, r).setHorizontalRule().run() },
    { title: "Lien vers une page", hint: "( @ ou [[ )", icon: "↗", keywords: ["lien", "page", "mention", "link"],
      run: (e, r) => chain(e, r).insertContent("@").run() },
    ...(hooks.newSubpage
      ? [{ title: "Sous-page", hint: "Nouvelle page rangée dans celle-ci", icon: "⊞", keywords: ["sous", "page", "enfant", "subpage", "nouvelle"],
          run: (e: Editor, r: Range) => {
            chain(e, r).run();
            hooks.newSubpage?.(e);
          } }]
      : []),
    { title: "Date du jour", hint: "Ex. « samedi 20 décembre »", icon: "📅", keywords: ["date", "aujourd'hui", "jour", "today"],
      run: (e, r) => chain(e, r).insertContent(longDate(new Date()) + " ").run() },
    { title: "Heure", hint: "Heure actuelle", icon: "🕒", keywords: ["heure", "maintenant", "time", "now"],
      run: (e, r) => chain(e, r).insertContent(new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + " ").run() },
    { title: "Image", hint: "Depuis un fichier", icon: "▣", keywords: ["image", "photo", "img"],
      run: (e, r) => {
        chain(e, r).run();
        hooks.pickImage(e);
      } },
    { title: "Fichier", hint: "Pièce jointe", icon: "⎘", keywords: ["fichier", "piece", "jointe", "pdf", "document"],
      run: (e, r) => {
        chain(e, r).run();
        hooks.pickFile(e);
      } },
    { title: "Équation", hint: "Bloc LaTeX  ( $$ )", icon: "∑", keywords: ["equation", "math", "latex", "formule"],
      run: (e, r) => {
        chain(e, r).run();
        void askMath(e, true);
      } },
    { title: "Équation en ligne", hint: "LaTeX dans le texte  ( $ )", icon: "x²", keywords: ["equation", "math", "latex", "inline"],
      run: (e, r) => {
        chain(e, r).run();
        void askMath(e, false);
      } },
    { title: "Intégration", hint: "Vidéo, carte, page web", icon: "◫", keywords: ["integration", "embed", "video", "youtube", "iframe"],
      run: (e, r) => {
        chain(e, r).run();
        void askEmbed(e);
      } },
  ];
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  const q = norm(query.trim());
  if (!q) return items;
  return items.filter((it) => norm(it.title).includes(q) || it.keywords.some((k) => norm(k).startsWith(q)));
}
