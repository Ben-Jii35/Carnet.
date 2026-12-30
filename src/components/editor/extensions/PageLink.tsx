import { InlinePageIcon } from "../../common/PageIcon";
import type { Editor, Range } from "@tiptap/core";
import Mention from "@tiptap/extension-mention";
import { NodeViewWrapper, ReactNodeViewRenderer, ReactRenderer, type ReactNodeViewProps } from "@tiptap/react";
import type { SuggestionKeyDownProps, SuggestionOptions, SuggestionProps } from "@tiptap/suggestion";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../../../api";
import { onScreen, useApp } from "../../../stores/app";
import { openElsewhere } from "../../tabs/openElsewhere";
import { liveEditor } from "../livePages";
import { displayTitle } from "../../../stores/tree";
import { Icon } from "../../common/Icon";
import { ContextMenu, type MenuItem } from "../../common/ContextMenu";
import { findJournal, journalDateOf, journalTitle, previewLines, relativeTime } from "../../home/format";
import { ensureJournal } from "../../../stores/journal";
import { scrollToHeading, setPendingAnchor } from "../anchor";
import { dateSuggestions, relativeName } from "../dateQuery";
import { t } from "../../../i18n";

interface Item {
  id: string | null; // null = créer une page (ou la note du jour si `date`)
  title: string;
  date?: Date;
  hint?: string;
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Pages proposées pour un lien, plus « Créer » si aucun titre ne correspond exactement. */
export function pageLinkItems(query: string): Item[] {
  const q = norm(query.trim());
  const pages = useApp.getState().pages.filter((p) => p.trashedAt === null && !p.isTemplate);
  const hits = pages
    .filter((p) => !q || norm(p.title).includes(q))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 8)
    .map((p): Item => ({ id: p.id, title: displayTitle(p) }));
  const dates = dateSuggestions(query).map((d): Item => {
    const existing = findJournal(pages, d);
    const title = existing?.title ?? journalTitle(d);
    return { id: existing?.id ?? null, title, date: d, hint: relativeName(d) ?? undefined };
  });
  const dateIds = new Set(dates.map((d) => d.id).filter(Boolean));
  const rest = hits.filter((h) => !dateIds.has(h.id));
  // « demain » : la date d'abord ; « Ma » (Maquettes) : les pages d'abord.
  const out = rest.some((h) => norm(h.title).startsWith(q)) ? [...rest, ...dates] : [...dates, ...rest];
  if (q && !pages.some((p) => norm(p.title) === q) && !dates.length) out.push({ id: null, title: query.trim() });
  return out.slice(0, 9);
}

interface Handle {
  onKeyDown: (p: SuggestionKeyDownProps) => boolean;
}

const LinkMenu = forwardRef<Handle, SuggestionProps<Item>>(function LinkMenu(props, ref) {
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [props.items]);
  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      const n = props.items.length;
      if (!n) return false;
      if (event.key === "ArrowDown") return setI((x) => (x + 1) % n), true;
      if (event.key === "ArrowUp") return setI((x) => (x + n - 1) % n), true;
      if (event.key === "Enter" || event.key === "Tab") return props.command(props.items[i]), true;
      return false;
    },
  }));
  if (!props.items.length) return <div className="slash-menu empty">{t("Tape le titre d'une page")}</div>;
  return (
    <div className="slash-menu">
      {props.items.map((it, k) => (
        <button
          key={it.date ? `d${it.date.getTime()}` : (it.id ?? "new")}
          className={`slash-item compact${k === i ? " selected" : ""}`}
          onMouseEnter={() => setI(k)}
          onMouseDown={(e) => {
            e.preventDefault();
            props.command(it);
          }}
        >
          <Icon name={it.date ? "calendar" : it.id ? "page" : "plus"} size={15} />
          <span className="slash-title">{it.id || it.date ? it.title : t("Créer « {0} »", it.title)}</span>
          {it.hint && <span className="slash-hint">{it.hint}</span>}
        </button>
      ))}
    </div>
  );
});

function place(el: HTMLElement, rect: DOMRect | null | undefined) {
  if (!rect) return;
  el.style.top = `${Math.min(rect.bottom + 6, window.innerHeight - 260)}px`;
  el.style.left = `${Math.min(rect.left, window.innerWidth - 300)}px`;
}

async function insertLink(editor: Editor, range: Range, item: Item) {
  let id = item.id;
  let label = item.title;
  if (!id && item.date) {
    const p = await ensureJournal(item.date);
    id = p.id;
    label = p.title;
  } else if (!id) {
    const p = await api.pageCreate(null, item.title);
    useApp.getState().upsertPage(p);
    id = p.id;
    label = p.title;
  }
  editor
    .chain()
    .focus()
    .insertContentAt(range, [{ type: "pageLink", attrs: { pageId: id, label } }, { type: "text", text: " " }])
    .run();
}

function suggestion(char: string): Omit<SuggestionOptions<Item>, "editor"> {
  return {
    char,
    allowSpaces: true,
    items: ({ query }) => pageLinkItems(query.replace(/\]\]$/, "")),
    command: ({ editor, range, props }) => void insertLink(editor, range, props).catch(useApp.getState().fail),
    render: () => {
      let r: ReactRenderer<Handle, SuggestionProps<Item>> | null = null;
      const close = () => {
        r?.destroy();
        r?.element.remove();
        r = null;
      };
      return {
        onStart: (props) => {
          r = new ReactRenderer(LinkMenu, { props, editor: props.editor });
          (r.element as HTMLElement).classList.add("slash-popup");
          document.body.appendChild(r.element);
          place(r.element as HTMLElement, props.clientRect?.());
        },
        onUpdate: (props) => {
          r?.updateProps(props);
          if (r) place(r.element as HTMLElement, props.clientRect?.());
        },
        onKeyDown: (props) => {
          if (props.event.key === "Escape") return close(), true;
          return r?.ref?.onKeyDown(props) ?? false;
        },
        onExit: close,
      };
    },
  };
}

/** Aperçu d'une page liée, affiché au survol du lien. */
function LinkPreview({ pageId, at }: { pageId: string; at: DOMRect }) {
  const page = useApp((s) => s.pages.find((p) => p.id === pageId));
  const [lines, setLines] = useState<ReturnType<typeof previewLines> | null>(null);
  useEffect(() => {
    if (!page || page.isLocked || page.kind !== "document") return setLines([]);
    let alive = true;
    api
      .pageGetContent(pageId)
      .then((c) => alive && setLines(previewLines(c.data, 7)))
      .catch(() => alive && setLines([]));
    return () => {
      alive = false;
    };
  }, [pageId, page?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!page) return null;
  const top = at.bottom + 260 > window.innerHeight ? Math.max(8, at.top - 236) : at.bottom + 6;
  return createPortal(
    <div className="link-preview" style={{ top, left: Math.min(at.left, window.innerWidth - 330) }}>
      <div className="lp-title">
        <InlinePageIcon icon={page.icon} />
        {displayTitle(page)}
      </div>
      {page.isLocked ? (
        <p className="muted small">{t("Page verrouillée")}</p>
      ) : page.kind !== "document" ? (
        <p className="muted small">{t("Ouvrir pour voir le contenu")}</p>
      ) : lines === null ? null : lines.length === 0 ? (
        <p className="muted small">{t("Page vide")}</p>
      ) : (
        <div className="journal-lines static">
          {lines.map((l, i) => (
            <span key={i} className={`jl ${l.kind}`}>
              {l.kind === "todo" ? "☐ " : l.kind === "done" ? "☑ " : ""}
              {l.text}
            </span>
          ))}
        </div>
      )}
      <div className="lp-foot muted">{t("Modifiée")} {relativeTime(page.updatedAt)}</div>
    </div>,
    document.body,
  );
}

function PageLinkView({ node, editor, getPos }: ReactNodeViewProps) {
  const pageId = node.attrs.pageId as string;
  const page = useApp((s) => s.pages.find((p) => p.id === pageId));
  const openPage = useApp((s) => s.openPage);
  const gone = !page || page.trashedAt !== null;
  const [hover, setHover] = useState<DOMRect | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const shown = page ? displayTitle(page) : (node.attrs.label as string) || t("Page");
  /** Remplace le lien par son texte (le titre affiché). */
  const unlink = () => {
    const pos = typeof getPos === "function" ? getPos() : undefined;
    if (typeof pos !== "number") return;
    const text = node.attrs.anchor ? `${shown} › ${node.attrs.anchor as string}` : shown;
    editor.chain().focus().insertContentAt({ from: pos, to: pos + node.nodeSize }, text).run();
  };
  const menuItems: MenuItem[] = [
    ...(gone ? [] : [{ icon: "page" as const, label: t("Ouvrir la page"), onClick: () => openPage(pageId) }, ...openElsewhere(pageId)]),
    ...(page && !gone
      ? [
          {
            icon: "copy" as const,
            label: t("Copier le lien [[…]]"),
            onClick: () =>
              void navigator.clipboard
                .writeText(`[[${page.title}${node.attrs.anchor ? `#${node.attrs.anchor as string}` : ""}]]`)
                .then(() => useApp.getState().toast(t("Lien copié")), useApp.getState().fail),
          },
        ]
      : []),
    ...(editor.isEditable ? [{ icon: "unlink" as const, label: t("Retirer le lien (garder le texte)"), onClick: unlink }] : []),
  ];
  return (
    <NodeViewWrapper as="span" className={`page-link${gone ? " gone" : ""}`} contentEditable={false}>
      <button
        type="button"
        title={gone ? t("Page supprimée") : undefined}
        onClick={() => {
          window.clearTimeout(timer.current);
          setHover(null);
          if (gone) return;
          const anchor = node.attrs.anchor as string | null;
          // Lien vers un titre d'une page à l'écran, celle-ci ou celle d'à côté : on y va directement.
          const ed = anchor && onScreen(pageId) ? liveEditor(pageId) : null;
          if (ed) {
            scrollToHeading(ed, anchor!);
            return;
          }
          if (anchor) setPendingAnchor(pageId, anchor);
          openPage(pageId);
        }}
        onAuxClick={(e) => {
          if (e.button !== 1 || gone) return;
          e.preventDefault();
          useApp.getState().openTab({ kind: "page", id: pageId }, true);
        }}
        onMouseEnter={(e) => {
          if (gone) return;
          const r = e.currentTarget.getBoundingClientRect();
          timer.current = window.setTimeout(() => setHover(r), 450);
        }}
        onMouseLeave={() => {
          window.clearTimeout(timer.current);
          setHover(null);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          window.clearTimeout(timer.current);
          setHover(null);
          setMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        <Icon name={page && journalDateOf(page.title) ? "calendar" : "page"} size={13} />
        {shown}
        {node.attrs.anchor && <span className="page-link-anchor"> › {node.attrs.anchor as string}</span>}
      </button>
      {hover && <LinkPreview pageId={pageId} at={hover} />}
      {menu && createPortal(<ContextMenu {...menu} items={menuItems} onClose={() => setMenu(null)} />, document.body)}
    </NodeViewWrapper>
  );
}

/**
 * Lien vers une autre page, inséré avec « @ » ou « [[ ». Le document stocke `pageId`,
 * que Rust indexe pour les rétroliens ; le titre affiché suit les renommages.
 */
export const PageLink = Mention.extend({
  name: "pageLink",
  addAttributes() {
    return {
      pageId: { default: null, parseHTML: (el) => el.getAttribute("data-page-id"), renderHTML: (a) => ({ "data-page-id": a.pageId }) },
      label: { default: "", parseHTML: (el) => el.textContent ?? "", renderHTML: () => ({}) },
      /** Titre visé dans la page liée (`[[Page#Titre]]`), ou null. */
      anchor: { default: null, parseHTML: (el) => el.getAttribute("data-anchor"), renderHTML: (a) => (a.anchor ? { "data-anchor": a.anchor } : {}) },
    };
  },
  parseHTML: () => [{ tag: "span[data-page-id]" }],
  renderHTML: ({ node }) => [
    "span",
    { "data-page-id": node.attrs.pageId, ...(node.attrs.anchor ? { "data-anchor": node.attrs.anchor } : {}), class: "page-link" },
    node.attrs.anchor ? `${node.attrs.label} › ${node.attrs.anchor}` : node.attrs.label,
  ],
  renderText: ({ node }) => (node.attrs.anchor ? `${node.attrs.label} › ${node.attrs.anchor}` : node.attrs.label),
  renderMarkdown: (node) => `[[${node.attrs?.label ?? ""}${node.attrs?.anchor ? `#${node.attrs.anchor}` : ""}]]`,
  addNodeView() {
    return ReactNodeViewRenderer(PageLinkView, { as: "span" });
  },
}).configure({ suggestions: [suggestion("@"), suggestion("[[")] });
