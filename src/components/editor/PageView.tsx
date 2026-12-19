import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { PageContent } from "../../api/types";
import { useApp } from "../../stores/app";
import { ancestors, displayTitle } from "../../stores/tree";
import { schedule } from "./autosave";
import { Editor } from "./Editor";
import { SaveIndicator } from "./SaveIndicator";

const EMOJIS = "📄 📝 📒 📚 💡 ✅ 📌 🎯 🚀 🧠 🗂 📅 💼 🏠 ✈️ 🍳 🎵 🎨 🔬 💻 🌱 ⭐ ❤️ 🔥".split(" ");

export function PageView({ id }: { id: string }) {
  const { pages, upsertPage, openPage, fail } = useApp();
  const page = pages.find((p) => p.id === id);
  const [content, setContent] = useState<PageContent | null>(null);
  const [title, setTitle] = useState(page?.title ?? "");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    setContent(null);
    setTitle(useApp.getState().pages.find((p) => p.id === id)?.title ?? "");
    api
      .pageGetContent(id)
      .then((c) => {
        if (!alive) return;
        setContent(c);
        // Nouvelle page vide : le curseur va dans le titre.
        const p = useApp.getState().pages.find((x) => x.id === id);
        if (p && !p.title) setTimeout(() => titleRef.current?.focus(), 0);
      })
      .catch(fail);
    return () => {
      alive = false;
    };
  }, [id, fail]);

  useEffect(() => {
    const el = titleRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [title]);

  if (!page) return <div className="empty-state">Page introuvable.</div>;

  const onTitle = (t: string) => {
    const clean = t.replace(/\n/g, " ");
    setTitle(clean);
    upsertPage({ ...page, title: clean });
    schedule(`title:${id}`, () => api.pageRename(id, clean).then(() => {}).catch(fail), 400);
  };

  const setIcon = (icon: string | null) => {
    setEmojiOpen(false);
    api.pageSetIcon(id, icon).then(upsertPage).catch(fail);
  };

  const crumbs = ancestors(pages, id);

  return (
    <div className="page">
      <header className="page-topbar">
        <nav className="crumbs">
          {crumbs.map((c) => (
            <span key={c.id}>
              <button className="crumb" onClick={() => openPage(c.id)}>
                {c.icon ?? ""} {displayTitle(c)}
              </button>
              <span className="crumb-sep">/</span>
            </span>
          ))}
          <span className="crumb current">{displayTitle({ title })}</span>
        </nav>
        <SaveIndicator />
      </header>
      <div className="page-body">
        <div className="page-head">
          <div className="icon-slot">
            <button className={`page-icon${page.icon ? "" : " placeholder"}`} onClick={() => setEmojiOpen((o) => !o)}>
              {page.icon ?? "＋ Icône"}
            </button>
            {emojiOpen && (
              <div className="emoji-grid">
                {EMOJIS.map((e) => (
                  <button key={e} onClick={() => setIcon(e)}>
                    {e}
                  </button>
                ))}
                {page.icon && (
                  <button className="emoji-remove" onClick={() => setIcon(null)}>
                    Retirer
                  </button>
                )}
              </div>
            )}
          </div>
          <textarea
            ref={titleRef}
            className="page-title"
            rows={1}
            placeholder="Sans titre"
            value={title}
            onChange={(e) => onTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "ArrowDown") {
                e.preventDefault();
                (document.querySelector(".editor .ProseMirror") as HTMLElement | null)?.focus();
              }
            }}
          />
        </div>
        {content ? <Editor key={id} pageId={id} initial={content.data} /> : <div className="editor loading" />}
      </div>
    </div>
  );
}
