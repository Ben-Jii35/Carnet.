// Page ouverte sur téléphone : titre, éditeur plein écran, barre de mise en forme au-dessus du clavier.
import type { Editor as CoreEditor } from "@tiptap/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, type PageContent } from "../../api";
import { Icon } from "../../components/common/Icon";
import { flushAll } from "../../components/editor/autosave";
import { Editor } from "../../components/editor/Editor";
import { t } from "../../i18n";
import { useApp } from "../../stores/app";
import { useSyncRun } from "../sync/runtime";
import { pageMenu, TopBar } from "./MobileApp";

/** Types de page qu'on écrit au doigt. Les autres (dessin, carte mentale, base…) restent sur l'ordinateur. */
const EDITABLE = new Set(["document"]);

export function MobilePage({ id }: { id: string }) {
  const page = useApp((s) => s.pages.find((p) => p.id === id));
  const unlocked = useApp((s) => s.unlocked.has(id));
  const nonce = useSyncRun((s) => s.nonce);
  const [content, setContent] = useState<PageContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<CoreEditor | null>(null);
  const [title, setTitle] = useState(page?.title ?? "");
  const [focused, setFocused] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  const locked = !!page?.isLocked && !unlocked;
  useEffect(() => {
    if (!page || locked || !EDITABLE.has(page.kind)) return;
    setContent(null);
    api.pageGetContent(id).then(setContent).catch((e) => setError(String(e)));
  }, [id, locked, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nouvelle page : on commence par le titre.
  useEffect(() => {
    if (page && !page.title && content) titleRef.current?.focus();
  }, [content]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => void flushAll(), []);

  // Titre sur plusieurs lignes : la zone suit sa hauteur.
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [title]);

  if (!page) {
    return (
      <div className="m-screen">
        <TopBar back />
        <p className="m-empty">{t("Cette page n'existe plus.")}</p>
      </div>
    );
  }

  const saveTitle = () => {
    const v = title.trim();
    if (v === page.title) return;
    api
      .pageRename(id, v)
      .then((p) => useApp.getState().upsertPage(p))
      .catch(useApp.getState().fail);
  };

  return (
    <div className={`m-screen m-page${focused ? " typing" : ""}`}>
      <TopBar
        back
        actions={
          <button className="m-icon-btn" aria-label={t("Plus d'actions")} onClick={() => pageMenu(page)}>
            <Icon name="more" size={22} />
          </button>
        }
      />
      <div className="m-body m-page-body">
        <div className="m-page-head">
          {page.icon && <span className="m-page-icon">{page.icon}</span>}
          <textarea
            ref={titleRef}
            className="m-page-title"
            rows={1}
            value={title}
            placeholder={t("Sans titre")}
            onChange={(e) => {
              setTitle(e.target.value.replace(/\n/g, ""));
            }}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                saveTitle();
                editor?.commands.focus("start");
              }
            }}
            enterKeyHint="next"
          />
        </div>
        {locked ? (
          <Unlock id={id} />
        ) : !EDITABLE.has(page.kind) ? (
          <div className="m-note">
            <Icon name="info" size={20} />
            <span>{t("Ce type de page (dessin, carte mentale, base de données…) se modifie sur l'ordinateur. Ses sous-pages restent accessibles depuis la liste.")}</span>
          </div>
        ) : error ? (
          <p className="m-empty">{error}</p>
        ) : content ? (
          <div
            className="editor m-editor"
            onFocus={() => {
              // Instance vivante (en mode strict, React en recrée une).
              const live = (document.querySelector(".m-editor .ProseMirror") as (HTMLElement & { editor?: CoreEditor }) | null)?.editor;
              if (live) setEditor(live);
              setFocused(true);
            }}
            onBlur={() => setTimeout(() => setFocused(!!document.activeElement?.closest(".m-editor, .m-format")), 100)}
          >
            <Editor pageId={id} initial={content.data} onReady={setEditor} />
          </div>
        ) : null}
      </div>
      {focused && editor && <FormatBar editor={editor} />}
    </div>
  );
}

function Unlock({ id }: { id: string }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const { setUnlocked, fail } = useApp();
  return (
    <form
      className="m-unlock"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api.lockUnlock(id, pw);
          setUnlocked(id, true);
        } catch (err) {
          fail(err);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Icon name="lock" size={28} />
      <p>{t("Page verrouillée")}</p>
      <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t("Mot de passe")} autoComplete="current-password" />
      <button className="btn primary" disabled={!pw || busy}>
        {t("Déverrouiller")}
      </button>
    </form>
  );
}

type Btn = { label: string; text: string; active?: () => boolean; run: () => void; cls?: string };

/** Barre de mise en forme, posée juste au-dessus du clavier. */
function FormatBar({ editor }: { editor: CoreEditor }) {
  const [, force] = useState(0);
  useEffect(() => {
    const up = () => force((n) => n + 1);
    editor.on("transaction", up);
    return () => {
      editor.off("transaction", up);
    };
  }, [editor]);
  const c = () => editor.chain().focus();
  const btns: Btn[] = [
    { label: t("Titre"), text: "H", active: () => editor.isActive("heading"), run: () => c().toggleHeading({ level: editor.isActive("heading", { level: 2 }) ? 3 : 2 }).run() },
    { label: t("Gras"), text: "B", cls: "b", active: () => editor.isActive("bold"), run: () => c().toggleBold().run() },
    { label: t("Italique"), text: "I", cls: "i", active: () => editor.isActive("italic"), run: () => c().toggleItalic().run() },
    { label: t("Barré"), text: "S", cls: "s", active: () => editor.isActive("strike"), run: () => c().toggleStrike().run() },
    { label: t("Liste à puces"), text: "•", active: () => editor.isActive("bulletList"), run: () => c().toggleBulletList().run() },
    { label: t("Liste numérotée"), text: "1.", active: () => editor.isActive("orderedList"), run: () => c().toggleOrderedList().run() },
    { label: t("Case à cocher"), text: "☐", active: () => editor.isActive("taskList"), run: () => c().toggleTaskList().run() },
    { label: t("Citation"), text: "❝", active: () => editor.isActive("blockquote"), run: () => c().toggleBlockquote().run() },
    { label: t("Surligner"), text: "▌", cls: "hl", active: () => editor.isActive("highlight"), run: () => c().toggleHighlight().run() },
  ];
  const can = editor.can();
  return (
    <div className="m-format" role="toolbar" aria-label={t("Mise en forme")} onMouseDown={(e) => e.preventDefault()}>
      <div className="m-format-scroll">
        {btns.map((b) => (
          <button key={b.label} aria-label={b.label} className={`${b.cls ?? ""}${b.active?.() ? " on" : ""}`} onPointerDown={(e) => e.preventDefault()} onClick={b.run}>
            {b.text}
          </button>
        ))}
      </div>
      <button aria-label={t("Annuler")} disabled={!can.undo()} onPointerDown={(e) => e.preventDefault()} onClick={() => c().undo().run()}>
        ↶
      </button>
      <button aria-label={t("Fermer le clavier")} onPointerDown={(e) => e.preventDefault()} onClick={() => (editor.commands.blur(), (document.activeElement as HTMLElement | null)?.blur())}>
        <Icon name="chevronDown" size={20} />
      </button>
    </div>
  );
}
