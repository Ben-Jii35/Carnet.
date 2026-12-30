import type { Editor, Range } from "@tiptap/core";
import { askText } from "../../common/prompt";
import type { IconName } from "../../common/Icon";
import type { EditorHooks } from "./index";
import { locale, t } from "../../../i18n";

/** Identifiant d'un bloc du menu ; sert aussi à choisir son aperçu (SlashPreview). */
export type SlashId =
  | "text" | "h1" | "h2" | "h3" | "bullets" | "numbers" | "tasks" | "toggle" | "callout" | "quote" | "code" | "table" | "cols2" | "cols3"
  | "toc" | "divider" | "pageLink" | "subpage" | "date" | "time" | "image" | "file" | "math" | "inlineMath" | "embed" | "database" | "drawing" | "mindmap";

export interface SlashItem {
  id: SlashId;
  title: string;
  hint: string;
  icon: IconName;
  keywords: string[];
  /** Proposé seulement là où le bloc a un sens. */
  when?: (editor: Editor) => boolean;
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

/** Heure courte, ex. « 14:05 ». */
export function shortTime(d: Date): string {
  return d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
}

/** Catalogue des blocs insérables avec « / ». */
export function slashItems(hooks: EditorHooks): SlashItem[] {
  const chain = (e: Editor, r: Range) => e.chain().focus().deleteRange(r);
  return [
    { id: "text", title: t("Texte"), hint: t("Paragraphe simple"), icon: "text", keywords: ["texte", "paragraphe", "text"],
      run: (e, r) => chain(e, r).setParagraph().run() },
    { id: "h1", title: t("Titre 1"), hint: t("Grand titre  ( # )"), icon: "heading1", keywords: ["titre", "h1", "heading"],
      run: (e, r) => chain(e, r).setHeading({ level: 1 }).run() },
    { id: "h2", title: t("Titre 2"), hint: t("Titre moyen  ( ## )"), icon: "heading2", keywords: ["titre", "h2", "heading"],
      run: (e, r) => chain(e, r).setHeading({ level: 2 }).run() },
    { id: "h3", title: t("Titre 3"), hint: t("Petit titre  ( ### )"), icon: "heading3", keywords: ["titre", "h3", "heading"],
      run: (e, r) => chain(e, r).setHeading({ level: 3 }).run() },
    { id: "bullets", title: t("Liste à puces"), hint: "( - )", icon: "list", keywords: ["liste", "puces", "bullet", "ul"],
      run: (e, r) => chain(e, r).toggleBulletList().run() },
    { id: "numbers", title: t("Liste numérotée"), hint: "( 1. )", icon: "listOrdered", keywords: ["liste", "numero", "ordered", "ol"],
      run: (e, r) => chain(e, r).toggleOrderedList().run() },
    { id: "tasks", title: t("Cases à cocher"), hint: t("Liste de tâches  ( [ ] )"), icon: "checkbox", keywords: ["tache", "case", "todo", "check"],
      run: (e, r) => chain(e, r).toggleTaskList().run() },
    { id: "toggle", title: t("Bloc dépliable"), hint: t("Contenu masqué sous un titre"), icon: "toggle", keywords: ["toggle", "deplier", "details", "replier"],
      run: (e, r) => chain(e, r).setDetails().updateAttributes("details", { open: true }).run() },
    { id: "callout", title: t("Encadré"), hint: t("Note, conseil, attention"), icon: "info", keywords: ["callout", "encadre", "note", "alerte"],
      run: (e, r) => chain(e, r).setCallout().run() },
    { id: "quote", title: t("Citation"), hint: "( > )", icon: "quote", keywords: ["citation", "quote"],
      run: (e, r) => chain(e, r).toggleBlockquote().run() },
    { id: "code", title: t("Code"), hint: t("Bloc de code coloré  ( ``` )"), icon: "code", keywords: ["code", "programme"],
      run: (e, r) => chain(e, r).toggleCodeBlock().run() },
    { id: "table", title: t("Tableau"), hint: t("3 × 3 avec en-tête"), icon: "table", keywords: ["tableau", "table", "grille"],
      run: (e, r) => chain(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { id: "database", title: t("Base de données"), hint: t("Une base du coffre, ou une nouvelle"), icon: "board", keywords: ["base", "donnees", "database", "kanban", "tableau", "vue"],
      run: (e, r) => chain(e, r).insertContent({ type: "databaseBlock" }).run() },
    { id: "drawing", title: t("Dessin"), hint: t("Un dessin du coffre, ou un nouveau"), icon: "pen", keywords: ["dessin", "schema", "croquis", "drawing", "excalidraw"],
      run: (e, r) => chain(e, r).insertContent({ type: "canvasBlock", attrs: { kind: "drawing" } }).run() },
    { id: "mindmap", title: t("Carte mentale"), hint: t("Une carte du coffre, ou une nouvelle"), icon: "mindmap", keywords: ["carte", "mentale", "mindmap", "idees"],
      run: (e, r) => chain(e, r).insertContent({ type: "canvasBlock", attrs: { kind: "mindmap" } }).run() },
    { id: "cols2", title: t("2 colonnes"), hint: t("Blocs côte à côte"), icon: "columns", keywords: ["colonnes", "cote", "columns", "deux"],
      when: (e) => e.can().setColumns(2), run: (e, r) => chain(e, r).setColumns(2).run() },
    { id: "cols3", title: t("3 colonnes"), hint: t("Blocs côte à côte"), icon: "columns3", keywords: ["colonnes", "cote", "columns", "trois"],
      when: (e) => e.can().setColumns(3), run: (e, r) => chain(e, r).setColumns(3).run() },
    { id: "toc", title: t("Table des matières"), hint: t("Titres de la page, cliquables"), icon: "outline", keywords: ["table", "matieres", "sommaire", "toc", "plan"],
      run: (e, r) => chain(e, r).insertTableOfContents().run() },
    { id: "divider", title: t("Séparateur"), hint: "( --- )", icon: "divider", keywords: ["separateur", "ligne", "hr", "divider"],
      run: (e, r) => chain(e, r).setHorizontalRule().run() },
    { id: "pageLink", title: t("Lien vers une page"), hint: t("( @ ou [[ )"), icon: "link", keywords: ["lien", "page", "mention", "link"],
      run: (e, r) => chain(e, r).insertContent("@").run() },
    ...(hooks.newSubpage
      ? [{ id: "subpage" as const, title: t("Sous-page"), hint: t("Nouvelle page rangée dans celle-ci"), icon: "subpage" as const, keywords: ["sous", "page", "enfant", "subpage", "nouvelle"],
          run: (e: Editor, r: Range) => {
            chain(e, r).run();
            hooks.newSubpage?.(e);
          } }]
      : []),
    { id: "date", title: t("Date du jour"), hint: t("Ex. « samedi 20 décembre »"), icon: "calendar", keywords: ["date", "aujourd'hui", "jour", "today"],
      run: (e, r) => chain(e, r).insertContent(longDate(new Date()) + " ").run() },
    { id: "time", title: t("Heure"), hint: t("Heure actuelle"), icon: "clock", keywords: ["heure", "maintenant", "time", "now"],
      run: (e, r) => chain(e, r).insertContent(shortTime(new Date()) + " ").run() },
    { id: "image", title: t("Image"), hint: t("Depuis un fichier"), icon: "image", keywords: ["image", "photo", "img"],
      run: (e, r) => {
        chain(e, r).run();
        hooks.pickImage(e);
      } },
    { id: "file", title: t("Fichier"), hint: t("Pièce jointe"), icon: "file", keywords: ["fichier", "piece", "jointe", "pdf", "document"],
      run: (e, r) => {
        chain(e, r).run();
        hooks.pickFile(e);
      } },
    { id: "math", title: t("Équation"), hint: t("Bloc LaTeX  ( $$ )"), icon: "sigma", keywords: ["equation", "math", "latex", "formule"],
      run: (e, r) => {
        chain(e, r).run();
        void askMath(e, true);
      } },
    { id: "inlineMath", title: t("Équation en ligne"), hint: t("LaTeX dans le texte  ( $ )"), icon: "superscript", keywords: ["equation", "math", "latex", "inline"],
      run: (e, r) => {
        chain(e, r).run();
        void askMath(e, false);
      } },
    { id: "embed", title: t("Intégration"), hint: t("Vidéo, carte, page web"), icon: "globe", keywords: ["integration", "embed", "video", "youtube", "iframe"],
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
