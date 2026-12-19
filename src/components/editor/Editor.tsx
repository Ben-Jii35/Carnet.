import { open } from "@tauri-apps/plugin-dialog";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, type Editor as TEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { useEffect } from "react";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { flush, schedule } from "./autosave";
import { SlashCommand } from "./extensions/SlashCommand";
import { insertImageFiles, insertImageNode, isImageFile, VaultImage } from "./extensions/VaultImage";

const lowlight = createLowlight(common);

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

async function pickImage(editor: TEditor) {
  const { fail } = useApp.getState();
  const picked = await open({
    multiple: true,
    title: "Insérer une image",
    filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }],
  });
  const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
  for (const p of paths) {
    try {
      const info = await api.fileImportPath(p);
      const name = p.split(/[\\/]/).pop() ?? null;
      insertImageNode(editor.view, info.id, name);
    } catch (e) {
      fail(e);
    }
  }
}

export function Editor({ pageId, initial }: { pageId: string; initial: unknown }) {
  const fail = useApp((s) => s.fail);

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ codeBlock: false, link: { openOnClick: false } }),
        CodeBlockLowlight.configure({ lowlight, defaultLanguage: null }),
        TaskList,
        TaskItem.configure({ nested: true }),
        VaultImage,
        Placeholder.configure({
          placeholder: ({ node }) =>
            node.type.name === "heading" ? "Titre" : "Écris, ou tape « / » pour insérer un bloc…",
        }),
        SlashCommand.configure({ pickImage }),
      ],
      content: initial as object,
      autofocus: false,
      editorProps: {
        attributes: { class: "prose", spellcheck: "true" },
        handlePaste: (view, event) => {
          const files = Array.from(event.clipboardData?.files ?? []).filter(isImageFile);
          if (!files.length) return false;
          void insertImageFiles(view, files, undefined, fail);
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          if (moved) return false;
          const files = Array.from(event.dataTransfer?.files ?? []).filter(isImageFile);
          if (!files.length) return false;
          event.preventDefault();
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          void insertImageFiles(view, files, pos, fail);
          return true;
        },
      },
      onUpdate: ({ editor }) => {
        schedule(pageId, () => api.pageSaveContent(pageId, editor.getJSON()).catch(fail));
      },
    },
    [pageId],
  );

  // Quitter la page = enregistrer tout de suite ce qui est en attente.
  useEffect(() => () => void flush(pageId), [pageId]);

  return <EditorContent editor={editor} className="editor" />;
}
