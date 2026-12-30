import { open } from "@tauri-apps/plugin-dialog";
import type { Editor as CoreEditor } from "@tiptap/core";
import type { NestedOptions } from "@tiptap/extension-drag-handle";
import DragHandle from "@tiptap/extension-drag-handle-react";
import { EditorContent, useEditor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import type { Node as PMNode } from "@tiptap/pm/model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NodeSelection } from "@tiptap/pm/state";
import { api, fileUrl } from "../../api";
import { importPath } from "../../api/importer";
import { useApp } from "../../stores/app";
import { openExternal } from "../common/openExternal";
import { openLightbox } from "../common/lightbox";
import { linkWikiRefs } from "../../stores/importLinks";
import { Icon } from "../common/Icon";
import { askText } from "../common/prompt";
import { flush, scheduleDoc } from "./autosave";
import { insertFiles } from "./dropFiles";
import { registerEditor } from "./livePages";
import { useBlockMenu } from "./BlockMenu";
import { SpellMenu } from "./SpellMenu";
import { nativeSpellcheck } from "../../stores/spell";
import { FormatMenu } from "./FormatMenu";
import { looksLikeMarkdown, markdownToDoc } from "./markdown";
import { buildExtensions, type EditorHooks } from "./extensions";
import { isPdf } from "./extensions/PdfBlock";
import { insertImageNode, isImageFile } from "./extensions/VaultImage";
import { usePrefs } from "../../stores/prefs";
import { t as tl } from "../../i18n";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

/** Seconde poignée : les blocs rangés dans une colonne (la première ne voit que le premier niveau). */
const IN_COLUMN: NestedOptions = {
  defaultRules: false,
  edgeDetection: "none",
  allowedContainers: ["column"],
  rules: [{ id: "inColumn", evaluate: ({ parent }) => (parent?.type.name === "column" ? 0 : 1000) }],
};

async function pickImage(pageId: string, editor: CoreEditor) {
  const { fail } = useApp.getState();
  const picked = await open({ multiple: true, title: tl("Insérer une image"), filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }] });
  for (const p of Array.isArray(picked) ? picked : picked ? [picked] : []) {
    try {
      const info = await importPath(pageId, p);
      insertImageNode(editor.view, info.id, p.split(/[\\/]/).pop() ?? null);
    } catch (e) {
      fail(e);
    }
  }
}

async function pickFile(pageId: string, editor: CoreEditor) {
  const { fail } = useApp.getState();
  const picked = await open({ multiple: true, title: tl("Joindre un fichier") });
  for (const p of Array.isArray(picked) ? picked : picked ? [picked] : []) {
    try {
      const info = await importPath(pageId, p);
      const name = p.split(/[\\/]/).pop() ?? "fichier";
      const type = isPdf(name, info.mime) ? "pdfBlock" : "fileBlock";
      editor.chain().focus().insertContent({ type, attrs: { fileId: info.id, name, size: info.size } }).run();
    } catch (e) {
      fail(e);
    }
  }
}

/** OCR de l'image sélectionnée : le texte reconnu est inséré sous l'image. */
async function extractImageText(editor: CoreEditor) {
  const { toast, fail } = useApp.getState();
  const sel = editor.state.selection;
  if (!(sel instanceof NodeSelection) || sel.node.type.name !== "image") return;
  const { fileId, src } = sel.node.attrs as { fileId: string | null; src: string | null };
  const url = fileId ? fileUrl(fileId) : src;
  if (!url) return;
  const after = sel.to;
  toast(tl("Reconnaissance du texte…"));
  try {
    const blob = await (await fetch(url)).blob();
    const { recognize } = await import("../pdf/ocr");
    const text = await recognize(blob);
    if (!text) return toast(tl("Aucun texte reconnu dans cette image"), "error");
    const paragraphs = text.split(/\n{2,}/).map((p) => ({
      type: "paragraph",
      content: p.split("\n").flatMap((line, i) => [...(i ? [{ type: "hardBreak" }] : []), ...(line ? [{ type: "text", text: line }] : [])]),
    }));
    editor.chain().focus().insertContentAt(Math.min(after, editor.state.doc.content.size), paragraphs).run();
    toast(tl("Texte ajouté sous l'image"));
  } catch (e) {
    fail(e);
  }
}

export function Editor({ pageId, initial, onReady }: { pageId: string; initial: unknown; onReady?: (e: CoreEditor) => void }) {
  const fail = useApp((s) => s.fail);
  const editorRef = useRef<CoreEditor | null>(null);

  const hooks: EditorHooks = useMemo(
    () => ({
      pageId,
      pickImage: (ed) => void pickImage(pageId, ed),
      pickFile: (ed) => void pickFile(pageId, ed),
      newSubpage: async (ed) => {
        const { fail, toast, upsertPage, refreshPages } = useApp.getState();
        const title = await askText({ title: tl("Nouvelle sous-page"), label: tl("Titre"), placeholder: tl("Sans titre"), confirmLabel: tl("Créer") });
        if (title === null) return;
        try {
          const p = await api.pageCreate(pageId, title.trim());
          upsertPage(p);
          void refreshPages();
          ed.chain().focus().insertContent([{ type: "pageLink", attrs: { pageId: p.id, label: p.title } }, { type: "text", text: " " }]).run();
          toast(tl("Sous-page créée"));
        } catch (e) {
          fail(e);
        }
      },
      editMath: async (kind, latex, pos) => {
        const ed = editorRef.current;
        if (!ed) return;
        const next = await askText({ title: tl("Modifier l'équation"), label: tl("LaTeX (vide = supprimer)"), initial: latex, multiline: kind === "block" });
        if (next === null) return;
        const c = ed.chain().setNodeSelection(pos);
        if (!next.trim()) (kind === "block" ? c.deleteBlockMath({ pos }) : c.deleteInlineMath({ pos })).run();
        else (kind === "block" ? c.updateBlockMath({ latex: next, pos }) : c.updateInlineMath({ latex: next, pos })).run();
      },
    }),
    [pageId],
  );

  const editor = useEditor(
    {
      extensions: buildExtensions(hooks),
      content: initial as object,
      autofocus: false,
      editorProps: {
        attributes: () => ({ class: "prose", spellcheck: nativeSpellcheck(), role: "textbox", "aria-multiline": "true", "aria-label": tl("Contenu de la page") }),
        // Ctrl / Cmd + clic sur un lien : ouvrir dans le navigateur (un clic simple place le curseur).
        handleClick: (_view, _pos, event) => {
          if (!(event.ctrlKey || event.metaKey)) return false;
          const href = (event.target as HTMLElement | null)?.closest("a[href]")?.getAttribute("href");
          if (!href || !/^(https?|mailto):/i.test(href)) return false;
          event.preventDefault();
          void openExternal(href);
          return true;
        },
        // Double-clic sur une image : affichage en grand.
        handleDoubleClickOn: (_view, _pos, node, _nodePos, event) => {
          if (node.type.name !== "image") return false;
          const t = event.target as HTMLElement;
          const src = t instanceof HTMLImageElement ? t.src : t.querySelector?.("img")?.src;
          if (!src) return false;
          openLightbox(src, String(node.attrs.alt ?? ""));
          return true;
        },
        handlePaste: (view, event) => {
          const all = Array.from(event.clipboardData?.files ?? []);
          // Avec du texte à côté (copie depuis un tableur, Word…), seules les images comptent.
          const files = event.clipboardData?.types.some((x) => x.startsWith("text/")) ? all.filter(isImageFile) : all;
          if (files.length) {
            void insertFiles(pageId, view, files, undefined, fail);
            return true;
          }
          // Markdown collé en texte brut (depuis un éditeur, ChatGPT, GitHub…) : on le met en forme.
          // L'instance vivante (en mode strict, editorRef peut pointer vers une instance détruite).
          const ed = ((view.dom as HTMLElement & { editor?: CoreEditor }).editor ?? editorRef.current) as CoreEditor | null;
          const text = event.clipboardData?.getData("text/plain") ?? "";
          // Ctrl Maj V : coller sans mise en forme (ProseMirror s'en charge, on ne convertit pas le Markdown).
          if ((view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey) return false;
          if (!ed || event.clipboardData?.types.includes("text/html") || ed.isActive("codeBlock") || !looksLikeMarkdown(text)) return false;
          const byTitle = new Map(useApp.getState().pages.filter((p) => p.trashedAt === null && p.kind !== "folder").map((p) => [p.title.toLowerCase(), { id: p.id, title: p.title }]));
          const blocks = linkWikiRefs(markdownToDoc(text), (t) => byTitle.get(t.toLowerCase()) ?? null).content ?? [];
          if (!blocks.length) return false;
          const single = blocks.length === 1 && blocks[0].type === "paragraph";
          ed.chain().focus().insertContent(single ? (blocks[0].content ?? []) : blocks).run();
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          if (moved) return false;
          // Page glissée depuis la barre latérale ou un dossier : on insère un lien vers elle.
          const dropped = event.dataTransfer?.getData("application/x-carnet-page");
          if (dropped) {
            const page = useApp.getState().pages.find((p) => p.id === dropped);
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
            if (!page || page.id === pageId || at === undefined) return true;
            event.preventDefault();
            const { schema } = view.state;
            if (!schema.nodes.pageLink) return true;
            const link = [schema.nodes.pageLink.create({ pageId: page.id, label: page.title }), schema.text(" ")];
            const $at = view.state.doc.resolve(at);
            const inline = $at.parent.inlineContent;
            if (inline && $at.parentOffset > 0 && !/\s/.test(view.state.doc.textBetween(at - 1, at) || " ")) link.unshift(schema.text(" "));
            view.dispatch(view.state.tr.insert(at, inline ? link : schema.nodes.paragraph.create(null, link)));
            view.focus();
            return true;
          }
          const files = Array.from(event.dataTransfer?.files ?? []);
          if (!files.length) return false;
          event.preventDefault();
          void insertFiles(pageId, view, files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos, fail);
          return true;
        },
      },
      onCreate: ({ editor }) => {
        editorRef.current = editor;
        onReady?.(editor);
      },
      onUpdate: ({ editor }) => {
        scheduleDoc(pageId, () => editor.getJSON(), (doc) => api.pageSaveContent(pageId, doc));
      },
    },
    [pageId],
  );

  // En mode strict, React recrée l'éditeur : on transmet toujours l'instance vivante.
  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editorRef.current = editor;
      onReady?.(editor);
    }
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps

  // Correcteur activé, coupé ou changé dans les paramètres : on rafraîchit les attributs de la vue.
  useEffect(
    () =>
      usePrefs.subscribe((st, prev) => {
        if ((st.spellcheck !== prev.spellcheck || st.spellLangs !== prev.spellLangs) && editor && !editor.isDestroyed) editor.view.dom.setAttribute("spellcheck", nativeSpellcheck());
      }),
    [editor],
  );

  useEffect(() => (editor && !editor.isDestroyed ? registerEditor(pageId, editor) : undefined), [editor, pageId]);

  // Quitter la page = enregistrer tout de suite ce qui est en attente.
  useEffect(() => () => void flush(pageId).catch(() => {}), [pageId]);

  // Poignée des colonnes entières : décalée à gauche, pour laisser la place à celle du bloc survolé.
  const outerPos = useRef(-1);
  const blockPos = useRef(-1);
  const inColumnPos = useRef(-1);
  const [overColumns, setOverColumns] = useState(false);
  const onOuterBlock = useCallback(({ node, pos }: { node: PMNode | null; pos: number }) => {
    const columns = node?.type.name === "columns";
    blockPos.current = pos;
    outerPos.current = columns ? pos : -1;
    setOverColumns(columns);
  }, []);
  const onColumnBlock = useCallback(({ pos }: { pos: number }) => {
    inColumnPos.current = pos;
  }, []);
  const outerRect = useCallback(() => {
    const dom = outerPos.current < 0 ? null : editorRef.current?.view.nodeDOM(outerPos.current);
    if (!(dom instanceof HTMLElement)) return null;
    return { getBoundingClientRect: () => { const r = dom.getBoundingClientRect(); return new DOMRect(r.x - 20, r.y, r.width + 20, r.height); } };
  }, []);

  const { gripProps, blockMenu } = useBlockMenu(editor, pageId);

  if (!editor) return null;
  const gripTitle = tl("Glisser pour déplacer le bloc, cliquer pour ouvrir le menu");
  return (
    <>
      <DragHandle editor={editor} onNodeChange={onOuterBlock} getReferencedVirtualElement={outerRect}>
        <div className="drag-grip" title={overColumns ? tl("Glisser pour déplacer les colonnes, cliquer pour ouvrir le menu") : gripTitle} {...gripProps(() => blockPos.current)}>
          <Icon name="grip" size={16} />
        </div>
      </DragHandle>
      <DragHandle editor={editor} pluginKey="columnBlockHandle" nested={IN_COLUMN} onNodeChange={onColumnBlock}>
        <div className="drag-grip in-column" title={gripTitle} {...gripProps(() => inColumnPos.current)}>
          <Icon name="grip" size={16} />
        </div>
      </DragHandle>
      {blockMenu}
      <BubbleMenu
        editor={editor}
        pluginKey="tableMenu"
        shouldShow={({ editor, state }) => editor.isActive("table") && state.selection.empty}
        options={{ placement: "top-start" }}
        className="table-menu"
      >
        <button onClick={() => editor.chain().focus().addRowAfter().run()}>{tl("+ Ligne")}</button>
        <button onClick={() => editor.chain().focus().addColumnAfter().run()}>{tl("+ Colonne")}</button>
        <button onClick={() => editor.chain().focus().deleteRow().run()}>{tl("− Ligne")}</button>
        <button onClick={() => editor.chain().focus().deleteColumn().run()}>{tl("− Colonne")}</button>
        <button onClick={() => editor.chain().focus().toggleHeaderRow().run()}>{tl("En-tête")}</button>
        <button className="danger-text" onClick={() => editor.chain().focus().deleteTable().run()}>
          {tl("Supprimer")}
        </button>
      </BubbleMenu>
      <BubbleMenu
        editor={editor}
        pluginKey="imageMenu"
        shouldShow={({ editor, state }) => editor.isEditable && state.selection instanceof NodeSelection && state.selection.node.type.name === "image"}
        options={{ placement: "top" }}
        className="table-menu"
      >
        <button onClick={() => void extractImageText(editor)} title={tl("Reconnaît le texte de l'image (hors ligne) et l'ajoute dessous")}>
          {tl("Extraire le texte")}
        </button>
        <button
          onClick={() => {
            const img = editor.view.nodeDOM(editor.state.selection.from) as HTMLElement | null;
            const src = img instanceof HTMLImageElement ? img.src : img?.querySelector?.("img")?.src;
            if (src) openLightbox(src, String((editor.state.selection as NodeSelection).node.attrs.alt ?? ""));
          }}
        >
          {tl("Agrandir")}
        </button>
      </BubbleMenu>
      <FormatMenu editor={editor} pageId={pageId} />
      <SpellMenu editor={editor} />
      <EditorContent editor={editor} className="editor" />
    </>
  );
}
