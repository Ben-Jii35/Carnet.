import type { Editor } from "@tiptap/core";
import { Highlight } from "@tiptap/extension-highlight";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Mathematics } from "@tiptap/extension-mathematics";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { BlockTarget } from "./BlockActions";
import { Callout } from "./Callout";
import { CodeBlock } from "./CodeBlock";
import { Column, Columns, PageDocument } from "./Columns";
import { CanvasBlock } from "./CanvasBlock";
import { DatabaseBlock } from "./DatabaseBlock";
import { Embed } from "./Embed";
import { FileBlock } from "./FileBlock";
import { PdfBlock } from "./PdfBlock";
import { EditorShortcuts } from "./EditorShortcuts";
import { EmojiSuggest } from "./EmojiSuggest";
import { FrenchTypography } from "./FrenchTypography";
import { usePrefs } from "../../../stores/prefs";
import { FindReplace } from "./FindReplace";
import { PageLink } from "./PageLink";
import { SpellCheck } from "./SpellCheck";
import { SlashCommand } from "./SlashCommand";
import { VaultImage } from "./VaultImage";
import { HeadingFold } from "./HeadingFold";
import { TableOfContents } from "./TableOfContents";
import { t } from "../../../i18n";

const lowlight = createLowlight(common);

export interface EditorHooks {
  /** Page modifiée. */
  pageId?: string;
  pickImage: (editor: Editor) => void;
  pickFile: (editor: Editor) => void;
  editMath: (kind: "inline" | "block", latex: string, pos: number) => void;
  /** Crée une sous-page de la page courante et y insère un lien. */
  newSubpage?: (editor: Editor) => void;
}

/**
 * Schéma du document, partagé par l'éditeur et par la conversion Markdown.
 * `hooks` absent = mode sans interface (conversion).
 */
export function buildExtensions(hooks?: EditorHooks) {
  const base = [
    PageDocument,
    StarterKit.configure({ document: false, codeBlock: false, link: { openOnClick: false, HTMLAttributes: { title: t("Ctrl + clic pour ouvrir") } } }),
    CodeBlock.configure({ lowlight, defaultLanguage: null }),
    TaskList,
    TaskItem.configure({ nested: true }),
    VaultImage,
    Callout,
    Columns,
    Column,
    Details.configure({ persist: true }),
    DetailsSummary,
    DetailsContent,
    TableKit.configure({ table: { resizable: true } }),
    Mathematics.configure({
      katexOptions: { throwOnError: false },
      inlineOptions: { onClick: (node, pos) => hooks?.editMath("inline", node.attrs.latex, pos) },
      blockOptions: { onClick: (node, pos) => hooks?.editMath("block", node.attrs.latex, pos) },
    }),
    FileBlock,
    PdfBlock,
    DatabaseBlock.configure({ parentId: hooks?.pageId ?? null }),
    CanvasBlock.configure({ parentId: hooks?.pageId ?? null }),
    Embed,
    PageLink,
    TableOfContents,
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    Markdown,
  ];
  if (!hooks) return base;
  return [
    ...base,
    FindReplace,
    SpellCheck,
    EditorShortcuts,
    HeadingFold,
    BlockTarget,
    EmojiSuggest,
    FrenchTypography.configure({ enabled: () => usePrefs.getState().typography }),
    Placeholder.configure({
      includeChildren: true,
      placeholder: ({ editor, node, pos }) => {
        if (node.type.name === "heading") return t("Titre");
        if (node.type.name === "detailsSummary") return t("Titre du bloc dépliable");
        // Colonne étroite : un texte court, qui tient sur une ligne.
        // Pendant une annulation, `pos` vient du document qui arrive : il peut dépasser l'actuel, plus court.
        const { doc } = editor.state;
        if (pos <= doc.content.size && doc.resolve(pos).node(1)?.type.name === "columns") return t("Écris, ou « / »");
        return t("Écris, ou tape « / » pour insérer un bloc…");
      },
    }),
    SlashCommand.configure({ hooks }),
  ];
}
