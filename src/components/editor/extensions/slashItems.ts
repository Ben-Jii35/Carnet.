import type { Editor, Range } from "@tiptap/core";
import { askText } from "../../common/prompt";
import type { EditorHooks } from "./index";
import { locale, t } from "../../../i18n";

export interface SlashItem {
  title: string;
  hint: string;
  icon: string;
  keywords: string[];
  run: (editor: Editor, range: Range) => void;
}

async function askEmbed(editor: Editor) {
  const url = await askText({ title: t("Intégrer une page web"), label: t("Adresse (YouTube, Vimeo, carte, site…)"), placeholder: "https://" });
  if (url && !editor.chain().focus().setEmbed(url).run()) {
    const { useApp } = await import("../../../stores/app");
    useApp.getState().toast(t("Adresse invalide"), "error");
  }
}

async function askMath(editor: Editor, block: boolean) {
  const latex = await askText({
    title: block ? t("Équation") : t("Équation en ligne"),
    label: t("LaTeX"),
    placeholder: t("E = mc^2"),
    multiline: block,
    confirmLabel: t("Insérer"),
  });
  if (!latex?.trim()) return;
  const c = editor.chain().focus();
  (block ? c.insertBlockMath({ latex }) : c.insertInlineMath({ latex })).run();
}

/** Date longue en français, ex. « samedi 20 décembre 2026 ». */
export function longDate(d: Date): string {
  return d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** Catalogue des blocs insérables avec « / ». */
export function slashItems(hooks: EditorHooks): SlashItem[] {
  const chain = (e: Editor, r: Range) => e.chain().focus().deleteRange(r);
  return [
    { title: t("Texte"), hint: t("Paragraphe simple"), icon: "¶", keywords: ["texte", "paragraphe", "text"],
      run: (e, r) => chain(e, r).setParagraph().run() },
    { title: t("Titre 1"), hint: t("Grand titre  ( # )"), icon: "H1", keywords: ["titre", "h1", "heading"],
      run: (e, r) => chain(e, r).setHeading({ level: 1 }).run() },
    { title: t("Titre 2"), hint: t("Titre moyen  ( ## )"), icon: "H2", keywords: ["titre", "h2", "heading"],
      run: (e, r) => chain(e, r).setHeading({ level: 2 }).run() },
    { title: t("Titre 3"), hint: t("Petit titre  ( ### )"), icon: "H3", keywords: ["titre", "h3", "heading"],
      run: (e, r) => chain(e, r).setHeading({ level: 3 }).run() },
    { title: t("Liste à puces"), hint: "( - )", icon: "•", keywords: ["liste", "puces", "bullet", "ul"],
      run: (e, r) => chain(e, r).toggleBulletList().run() },
    { title: t("Liste numérotée"), hint: "( 1. )", icon: "1.", keywords: ["liste", "numero", "ordered", "ol"],
      run: (e, r) => chain(e, r).toggleOrderedList().run() },
    { title: t("Cases à cocher"), hint: t("Liste de tâches  ( [ ] )"), icon: "☐", keywords: ["tache", "case", "todo", "check"],
      run: (e, r) => chain(e, r).toggleTaskList().run() },
    { title: t("Bloc dépliable"), hint: t("Contenu masqué sous un titre"), icon: "▸", keywords: ["toggle", "deplier", "details", "replier"],
      run: (e, r) => chain(e, r).setDetails().updateAttributes("details", { open: true }).run() },
    { title: t("Encadré"), hint: t("Note, conseil, attention"), icon: "!", keywords: ["callout", "encadre", "note", "alerte"],
      run: (e, r) => chain(e, r).setCallout().run() },
    { title: t("Citation"), hint: "( > )", icon: "“", keywords: ["citation", "quote"],
      run: (e, r) => chain(e, r).toggleBlockquote().run() },
    { title: t("Code"), hint: t("Bloc de code coloré  ( ``` )"), icon: "{}", keywords: ["code", "programme"],
      run: (e, r) => chain(e, r).toggleCodeBlock().run() },
    { title: t("Tableau"), hint: t("3 × 3 avec en-tête"), icon: "▦", keywords: ["tableau", "table", "grille"],
      run: (e, r) => chain(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { title: t("Table des matières"), hint: t("Titres de la page, cliquables"), icon: "≡", keywords: ["table", "matieres", "sommaire", "toc", "plan"],
      run: (e, r) => chain(e, r).insertTableOfContents().run() },
    { title: t("Séparateur"), hint: "( --- )", icon: "—", keywords: ["separateur", "ligne", "hr", "divider"],
      run: (e, r) => chain(e, r).setHorizontalRule().run() },
    { title: t("Lien vers une page"), hint: t("( @ ou [[ )"), icon: "↗", keywords: ["lien", "page", "mention", "link"],
      run: (e, r) => chain(e, r).insertContent("@").run() },
    ...(hooks.newSubpage
      ? [{ title: t("Sous-page"), hint: t("Nouvelle page rangée dans celle-ci"), icon: "⊞", keywords: ["sous", "page", "enfant", "subpage", "nouvelle"],
          run: (e: Editor, r: Range) => {
            chain(e, r).run();
            hooks.newSubpage?.(e);
          } }]
      : []),
    { title: t("Date du jour"), hint: t("Ex. « samedi 20 décembre »"), icon: "📅", keywords: ["date", "aujourd'hui", "jour", "today"],
      run: (e, r) => chain(e, r).insertContent(longDate(new Date()) + " ").run() },
    { title: t("Heure"), hint: t("Heure actuelle"), icon: "🕒", keywords: ["heure", "maintenant", "time", "now"],
      run: (e, r) => chain(e, r).insertContent(new Date().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) + " ").run() },
    { title: t("Image"), hint: t("Depuis un fichier"), icon: "▣", keywords: ["image", "photo", "img"],
      run: (e, r) => {
        chain(e, r).run();
        hooks.pickImage(e);
      } },
    { title: t("Fichier"), hint: t("Pièce jointe"), icon: "⎘", keywords: ["fichier", "piece", "jointe", "pdf", "document"],
      run: (e, r) => {
        chain(e, r).run();
        hooks.pickFile(e);
      } },
    { title: t("Équation"), hint: t("Bloc LaTeX  ( $$ )"), icon: "∑", keywords: ["equation", "math", "latex", "formule"],
      run: (e, r) => {
        chain(e, r).run();
        void askMath(e, true);
      } },
    { title: t("Équation en ligne"), hint: t("LaTeX dans le texte  ( $ )"), icon: "x²", keywords: ["equation", "math", "latex", "inline"],
      run: (e, r) => {
        chain(e, r).run();
        void askMath(e, false);
      } },
    { title: t("Intégration"), hint: t("Vidéo, carte, page web"), icon: "◫", keywords: ["integration", "embed", "video", "youtube", "iframe"],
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
