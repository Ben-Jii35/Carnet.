import type { Editor, Range } from "@tiptap/core";
import Mention from "@tiptap/extension-mention";
import { NodeViewWrapper, ReactNodeViewRenderer, ReactRenderer, type ReactNodeViewProps } from "@tiptap/react";
import type { SuggestionKeyDownProps, SuggestionOptions, SuggestionProps } from "@tiptap/suggestion";
import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { api } from "../../../api";
import { useApp } from "../../../stores/app";
import { displayTitle } from "../../../stores/tree";
import { Icon } from "../../common/Icon";
import { journalDateOf, journalTitle } from "../../home/format";
import { ensureJournal } from "../../../stores/journal";
import { dateSuggestions, relativeName } from "../dateQuery";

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
    const title = journalTitle(d);
    const existing = pages.find((p) => p.kind === "document" && p.title === title);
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
  if (!props.items.length) return <div className="slash-menu empty">Tape le titre d'une page</div>;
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
          <span className="slash-title">{it.id || it.date ? it.title : `Créer « ${it.title} »`}</span>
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

function PageLinkView({ node }: ReactNodeViewProps) {
  const pageId = node.attrs.pageId as string;
  const page = useApp((s) => s.pages.find((p) => p.id === pageId));
  const openPage = useApp((s) => s.openPage);
  const gone = !page || page.trashedAt !== null;
  return (
    <NodeViewWrapper as="span" className={`page-link${gone ? " gone" : ""}`} contentEditable={false}>
      <button
        type="button"
        title={gone ? "Page supprimée" : "Ouvrir la page"}
        onClick={() => !gone && openPage(pageId)}
      >
        <Icon name={page && journalDateOf(page.title) ? "calendar" : "page"} size={13} />
        {page ? displayTitle(page) : (node.attrs.label as string) || "Page"}
      </button>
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
    };
  },
  parseHTML: () => [{ tag: "span[data-page-id]" }],
  renderHTML: ({ node }) => ["span", { "data-page-id": node.attrs.pageId, class: "page-link" }, node.attrs.label],
  renderText: ({ node }) => node.attrs.label,
  renderMarkdown: (node) => `[[${node.attrs?.label ?? ""}]]`,
  addNodeView() {
    return ReactNodeViewRenderer(PageLinkView, { as: "span" });
  },
}).configure({ suggestions: [suggestion("@"), suggestion("[[")] });
