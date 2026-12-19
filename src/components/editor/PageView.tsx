import { open, save } from "@tauri-apps/plugin-dialog";
import type { Editor as CoreEditor } from "@tiptap/core";
import { useEffect, useRef, useState } from "react";
import { api, fileUrl } from "../../api";
import type { PageContent, PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { ancestors, displayTitle } from "../../stores/tree";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { DatabaseView } from "../database/DatabaseView";
import { RowProperties } from "../database/RowProperties";
import { Icon } from "../common/Icon";
import { flush, schedule } from "./autosave";
import { Editor } from "./Editor";
import { docToMarkdown } from "./markdown";
import { SaveIndicator } from "./SaveIndicator";

const EMOJIS = "📄 📝 📒 📚 💡 ✅ 📌 🎯 🚀 🧠 🗂 📅 💼 🏠 ✈️ 🍳 🎵 🎨 🔬 💻 🌱 ⭐ ❤️ 🔥".split(" ");
const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "avif"];

const safeFileName = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "page";

export function PageView({ id }: { id: string }) {
  const { pages, upsertPage, openPage, fail, toast } = useApp();
  const page = pages.find((p) => p.id === id);
  const [content, setContent] = useState<PageContent | null>(null);
  const [title, setTitle] = useState(page?.title ?? "");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [backlinks, setBacklinks] = useState<PageMeta[]>([]);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<CoreEditor | null>(null);

  useEffect(() => {
    let alive = true;
    setContent(null);
    setTitle(useApp.getState().pages.find((p) => p.id === id)?.title ?? "");
    api
      .pageGetContent(id)
      .then((c) => {
        if (!alive) return;
        setContent(c);
        const p = useApp.getState().pages.find((x) => x.id === id);
        if (p && !p.title) setTimeout(() => titleRef.current?.focus(), 0);
      })
      .catch(fail);
    api.pageBacklinks(id).then((b) => alive && setBacklinks(b)).catch(() => {});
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

  const pickCover = async () => {
    const f = await open({ title: "Image de couverture", filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }] });
    if (typeof f !== "string") return;
    try {
      await flush(id);
      const info = await api.fileImportPath(f);
      upsertPage(await api.pageSetCover(id, info.id));
    } catch (e) {
      fail(e);
    }
  };

  const removeCover = async () => {
    await flush(id);
    api.pageSetCover(id, null).then(upsertPage).catch(fail);
  };

  const exportMarkdown = async () => {
    const doc = editorRef.current?.getJSON() ?? content?.data;
    const dest = await save({
      title: "Exporter en Markdown",
      defaultPath: `${safeFileName(displayTitle(page))}.md`,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (!dest) return;
    try {
      const md = `# ${displayTitle(page)}\n\n${docToMarkdown(doc)}\n`;
      const n = await api.markdownExport(md, dest);
      toast(n ? `Exporté avec ${n} image(s) dans assets/` : "Page exportée en Markdown");
    } catch (e) {
      fail(e);
    }
  };

  const items: MenuItem[] = [
    ...(page.kind === "database" ? [] : [{ label: "Exporter en Markdown…", onClick: exportMarkdown }]),
    { label: "Exporter en PDF / imprimer…", onClick: () => window.print() },
    {
      label: page.isTemplate ? "Ne plus utiliser comme modèle" : "Utiliser comme modèle",
      onClick: () =>
        api
          .pageSetTemplate(id, !page.isTemplate)
          .then((p) => {
            upsertPage(p);
            toast(p.isTemplate ? "Page ajoutée aux modèles (menu « Nouvelle page »)" : "Page retirée des modèles");
          })
          .catch(fail),
    },
    {
      label: page.coverFile ? "Changer la couverture…" : "Ajouter une couverture…",
      onClick: pickCover,
    },
  ];

  const crumbs = ancestors(pages, id);

  return (
    <div className="page">
      <header className="page-topbar">
        <nav className="crumbs">
          {page.isTemplate && <span className="badge">Modèle</span>}
          {crumbs.map((c) => (
            <span key={c.id}>
              <button className="crumb" onClick={() => openPage(c.id)}>
                {c.icon ? `${c.icon} ` : ""}
                {displayTitle(c)}
              </button>
              <span className="crumb-sep">/</span>
            </span>
          ))}
          <span className="crumb current">{displayTitle({ title })}</span>
        </nav>
        <div className="row">
          <SaveIndicator />
          <button
            className="icon-btn"
            title="Options de la page"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenu({ x: r.right - 220, y: r.bottom + 4 });
            }}
          >
            <Icon name="more" size={18} />
          </button>
        </div>
      </header>
      {page.coverFile && (
        <div className="cover">
          <img src={fileUrl(page.coverFile)} alt="" />
          <div className="cover-actions">
            <button className="btn small" onClick={pickCover}>
              Changer
            </button>
            <button className="btn small" onClick={removeCover}>
              Retirer
            </button>
          </div>
        </div>
      )}
      <div className={`page-body${page.coverFile ? " with-cover" : ""}${page.kind === "database" ? " wide" : ""}`}>
        <div className="page-head">
          <div className="page-head-actions">
            {!page.icon && (
              <button className="ghost-action" onClick={() => setEmojiOpen((o) => !o)}>
                Ajouter une icône
              </button>
            )}
            {!page.coverFile && (
              <button className="ghost-action" onClick={pickCover}>
                Ajouter une couverture
              </button>
            )}
          </div>
          <div className="icon-slot">
            {page.icon && (
              <button className="page-icon" onClick={() => setEmojiOpen((o) => !o)}>
                {page.icon}
              </button>
            )}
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
                editorRef.current?.commands.focus("start");
              }
            }}
          />
        </div>
        {page.kind === "database" ? null : <RowProperties key={`rp-${id}`} pageId={id} />}
        {page.kind === "database" ? (
          <DatabaseView key={`db-${id}`} pageId={id} />
        ) : content ? (
          <Editor key={id} pageId={id} initial={content.data} onReady={(e) => (editorRef.current = e)} />
        ) : (
          <div className="editor loading" />
        )}
        {backlinks.length > 0 && (
          <section className="backlinks">
            <h4>Pages qui mentionnent celle-ci</h4>
            {backlinks.map((b) => (
              <button key={b.id} className="backlink" onClick={() => openPage(b.id)}>
                <Icon name="link" size={14} />
                {b.icon ? `${b.icon} ` : ""}
                {displayTitle(b)}
              </button>
            ))}
          </section>
        )}
      </div>
      {menu && <ContextMenu {...menu} items={items} onClose={() => setMenu(null)} />}
    </div>
  );
}
