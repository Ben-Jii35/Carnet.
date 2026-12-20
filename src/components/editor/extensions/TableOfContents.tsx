import { mergeAttributes, Node, type Editor } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type ReactNodeViewProps } from "@tiptap/react";
import { t } from "../../../i18n";

interface Heading {
  level: number;
  text: string;
  pos: number;
}

export function collectHeadings(editor: Editor): Heading[] {
  const out: Heading[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "heading") out.push({ level: node.attrs.level as number, text: node.textContent, pos });
    return node.type.name !== "heading";
  });
  return out.filter((h) => h.text.trim());
}

function TocView({ editor }: ReactNodeViewProps) {
  const headings = useEditorState({ editor, selector: ({ editor: e }) => collectHeadings(e), equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  const min = Math.min(...headings.map((h) => h.level), 3);
  const go = (pos: number) => {
    const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
    dom?.scrollIntoView({ behavior: "smooth", block: "start" });
    editor.chain().focus().setTextSelection(pos + 1).run();
  };
  return (
    <NodeViewWrapper className="toc" contentEditable={false} data-drag-handle>
      <div className="toc-label">{t("Table des matières")}</div>
      {headings.length === 0 ? (
        <p className="muted small">{t("Ajoute des titres à la page : ils apparaîtront ici.")}</p>
      ) : (
        headings.map((h, i) => (
          <button key={i} className="toc-item" style={{ paddingLeft: 6 + (h.level - min) * 16 }} onClick={() => go(h.pos)}>
            {h.text}
          </button>
        ))
      )}
    </NodeViewWrapper>
  );
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableOfContents: { insertTableOfContents: () => ReturnType };
  }
}

/** Bloc « Table des matières », toujours à jour avec les titres de la page. */
export const TableOfContents = Node.create({
  name: "tableOfContents",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  parseHTML: () => [{ tag: 'nav[data-type="toc"]' }],
  renderHTML: ({ HTMLAttributes }) => ["nav", mergeAttributes(HTMLAttributes, { "data-type": "toc" })],
  addNodeView() {
    return ReactNodeViewRenderer(TocView);
  },
  addCommands() {
    return {
      insertTableOfContents:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: this.name }),
    };
  },
  // En Markdown, la table des matières n'a pas d'équivalent : elle disparaît à l'export.
  renderMarkdown: () => "",
});
