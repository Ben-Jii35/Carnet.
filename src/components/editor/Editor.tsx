import { open } from "@tauri-apps/plugin-dialog";
import type { Editor as CoreEditor } from "@tiptap/core";
import DragHandle from "@tiptap/extension-drag-handle-react";
import { EditorContent, useEditor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { useEffect, useMemo, useRef } from "react";
import { api } from "../../api";
import { importPath } from "../../api/importer";
import { useApp } from "../../stores/app";
import { openExternal } from "../common/openExternal";
import { openLightbox } from "../common/lightbox";
import { linkWikiRefs } from "../../stores/importLinks";
import { Icon } from "../common/Icon";
import { askText } from "../common/prompt";
import { flush, schedule } from "./autosave";
import { FormatMenu } from "./FormatMenu";
import { looksLikeMarkdown, markdownToDoc } from "./markdown";
import { buildExtensions, type EditorHooks } from "./extensions";
import { insertImageFiles, insertImageNode, isImageFile } from "./extensions/VaultImage";
import { usePrefs } from "../../stores/prefs";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

async function pickImage(editor: CoreEditor) {
  const { fail } = useApp.getState();
  const picked = await open({ multiple: true, title: "Insérer une image", filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }] });
  for (const p of Array.isArray(picked) ? picked : picked ? [picked] : []) {
    try {
      const info = await importPath(p);
      insertImageNode(editor.view, info.id, p.split(/[\\/]/).pop() ?? null);
    } catch (e) {
      fail(e);
    }
  }
}

async function pickFile(editor: CoreEditor) {
  const { fail } = useApp.getState();
  const picked = await open({ multiple: true, title: "Joindre un fichier" });
  for (const p of Array.isArray(picked) ? picked : picked ? [picked] : []) {
    try {
      const info = await importPath(p);
      const name = p.split(/[\\/]/).pop() ?? "fichier";
      editor.chain().focus().insertContent({ type: "fileBlock", attrs: { fileId: info.id, name, size: info.size } }).run();
    } catch (e) {
      fail(e);
    }
  }
}

export function Editor({ pageId, initial, onReady }: { pageId: string; initial: unknown; onReady?: (e: CoreEditor) => void }) {
  const fail = useApp((s) => s.fail);
  const editorRef = useRef<CoreEditor | null>(null);

  const hooks: EditorHooks = useMemo(
    () => ({
      pickImage,
      pickFile,
      newSubpage: async (ed) => {
        const { fail, toast, upsertPage, refreshPages } = useApp.getState();
        const title = await askText({ title: "Nouvelle sous-page", label: "Titre", placeholder: "Sans titre", confirmLabel: "Créer" });
        if (title === null) return;
        try {
          const p = await api.pageCreate(pageId, title.trim());
          upsertPage(p);
          void refreshPages();
          ed.chain().focus().insertContent([{ type: "pageLink", attrs: { pageId: p.id, label: p.title } }, { type: "text", text: " " }]).run();
          toast("Sous-page créée");
        } catch (e) {
          fail(e);
        }
      },
      editMath: async (kind, latex, pos) => {
        const ed = editorRef.current;
        if (!ed) return;
        const next = await askText({ title: "Modifier l'équation", label: "LaTeX (vide = supprimer)", initial: latex, multiline: kind === "block" });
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
        attributes: () => ({ class: "prose", spellcheck: usePrefs.getState().spellcheck ? "true" : "false" }),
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
          const files = Array.from(event.clipboardData?.files ?? []).filter(isImageFile);
          if (files.length) {
            void insertImageFiles(view, files, undefined, fail);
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
          const files = Array.from(event.dataTransfer?.files ?? []).filter(isImageFile);
          if (!files.length) return false;
          event.preventDefault();
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          void insertImageFiles(view, files, pos, fail);
          return true;
        },
      },
      onCreate: ({ editor }) => {
        editorRef.current = editor;
        onReady?.(editor);
      },
      onUpdate: ({ editor }) => {
        schedule(pageId, () => api.pageSaveContent(pageId, editor.getJSON()).catch(fail));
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

  // Correcteur activé ou coupé dans les paramètres : on rafraîchit les attributs de la vue.
  useEffect(
    () =>
      usePrefs.subscribe((st, prev) => {
        if (st.spellcheck !== prev.spellcheck && editor && !editor.isDestroyed) editor.view.dom.setAttribute("spellcheck", String(st.spellcheck));
      }),
    [editor],
  );

  // Quitter la page = enregistrer tout de suite ce qui est en attente.
  useEffect(() => () => void flush(pageId), [pageId]);

  if (!editor) return null;
  return (
    <>
      <DragHandle editor={editor}>
        <div className="drag-grip" title="Glisser pour déplacer le bloc">
          <Icon name="grip" size={16} />
        </div>
      </DragHandle>
      <BubbleMenu
        editor={editor}
        pluginKey="tableMenu"
        shouldShow={({ editor, state }) => editor.isActive("table") && state.selection.empty}
        options={{ placement: "top-start" }}
        className="table-menu"
      >
        <button onClick={() => editor.chain().focus().addRowAfter().run()}>+ Ligne</button>
        <button onClick={() => editor.chain().focus().addColumnAfter().run()}>+ Colonne</button>
        <button onClick={() => editor.chain().focus().deleteRow().run()}>− Ligne</button>
        <button onClick={() => editor.chain().focus().deleteColumn().run()}>− Colonne</button>
        <button onClick={() => editor.chain().focus().toggleHeaderRow().run()}>En-tête</button>
        <button className="danger-text" onClick={() => editor.chain().focus().deleteTable().run()}>
          Supprimer
        </button>
      </BubbleMenu>
      <FormatMenu editor={editor} pageId={pageId} />
      <EditorContent editor={editor} className="editor" />
    </>
  );
}
