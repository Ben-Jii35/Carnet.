import type { Editor, Range } from "@tiptap/core";

export interface SlashItem {
  title: string;
  hint: string;
  icon: string;
  keywords: string[];
  run: (editor: Editor, range: Range) => void;
}

/** Catalogue des blocs insérables avec « / ». */
export function slashItems(pickImage: (editor: Editor) => void): SlashItem[] {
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
    { title: "Cases à cocher", hint: "Liste de tâches  ( [ ] )", icon: "☑", keywords: ["tache", "case", "todo", "check"],
      run: (e, r) => chain(e, r).toggleTaskList().run() },
    { title: "Citation", hint: "( > )", icon: "❝", keywords: ["citation", "quote"],
      run: (e, r) => chain(e, r).toggleBlockquote().run() },
    { title: "Code", hint: "Bloc de code coloré  ( ``` )", icon: "</>", keywords: ["code", "programme"],
      run: (e, r) => chain(e, r).toggleCodeBlock().run() },
    { title: "Séparateur", hint: "( --- )", icon: "—", keywords: ["separateur", "ligne", "hr", "divider"],
      run: (e, r) => chain(e, r).setHorizontalRule().run() },
    { title: "Image", hint: "Depuis un fichier", icon: "🖼", keywords: ["image", "photo", "img"],
      run: (e, r) => {
        chain(e, r).run();
        pickImage(e);
      } },
  ];
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  const q = norm(query.trim());
  if (!q) return items;
  return items.filter((it) => norm(it.title).includes(q) || it.keywords.some((k) => norm(k).startsWith(q)));
}
