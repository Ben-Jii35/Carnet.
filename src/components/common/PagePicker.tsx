import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { ancestors, buildTree, displayTitle, type TreeNode } from "../../stores/tree";
import { t } from "../../i18n";
import { fold } from "../search/match";
import { Icon, kindIcon } from "./Icon";
import { PageIcon } from "./PageIcon";
import { Popover, usePopover } from "./Popover";

interface RowItem {
  page: PageMeta;
  depth: number;
  /** Chemin affiché dans les résultats de recherche. */
  path?: string;
  parent: boolean;
}

const MAX_RESULTS = 60;
const pathOf = (pages: PageMeta[], id: string) => ancestors(pages, id).map(displayTitle).join(" / ");

/** Choix d'une page dans l'arborescence du coffre, avec recherche. Un dossier se déplie, il ne se choisit pas. */
export function PagePicker({ id, value, onChange }: { id?: string; value: string | null; onChange: (id: string | null) => void }) {
  const pages = useApp((s) => s.pages);
  const pop = usePopover();
  const page = pages.find((p) => p.id === value && p.trashedAt === null);
  const path = page && pathOf(pages, page.id);
  return (
    <>
      <button id={id} type="button" className="input page-pick" aria-haspopup="tree" aria-expanded={!!pop.anchor} title={page && (path ? `${path} / ${displayTitle(page)}` : displayTitle(page))} onClick={pop.open}>
        {page ? (
          <>
            <PageIcon icon={page.icon} fallback={kindIcon(page.kind)} size={14} />
            <span className="page-pick-text">
              {path && <span className="page-pick-path">{path}</span>}
              <span className="page-pick-title">{displayTitle(page)}</span>
            </span>
          </>
        ) : (
          <span className="page-pick-text muted">{t("Aucune")}</span>
        )}
        <Icon name="chevronDown" size={13} />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={320} className="page-pop">
          <PageTree
            value={page?.id ?? null}
            onPick={(next) => {
              pop.close();
              if (next !== value) onChange(next);
            }}
          />
        </Popover>
      )}
    </>
  );
}

function PageTree({ value, onPick }: { value: string | null; onPick: (id: string | null) => void }) {
  const pages = useApp((s) => s.pages);
  const [query, setQuery] = useState("");
  // Ouvert sur la page choisie ; sinon le premier niveau, dossiers dépliés.
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(value ? ancestors(pages, value).map((p) => p.id) : pages.filter((p) => p.kind === "folder" && !p.parentId).map((p) => p.id)));
  const [at, setAt] = useState<string | null>(value);
  const list = useRef<HTMLDivElement>(null);
  const tree = useMemo(() => buildTree(pages), [pages]);

  const rows = useMemo((): RowItem[] => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (words.length)
      return pages
        .filter((p) => p.trashedAt === null && !p.isTemplate && p.kind !== "folder")
        .map((page) => ({ page, depth: 0, parent: false, path: pathOf(pages, page.id) }))
        .filter(({ page, path }) => words.every((w) => fold(`${path} ${displayTitle(page)}`).includes(w)))
        .sort((a, b) => Number(!fold(displayTitle(a.page)).includes(words[0])) - Number(!fold(displayTitle(b.page)).includes(words[0])) || displayTitle(a.page).localeCompare(displayTitle(b.page), "fr", { numeric: true }))
        .slice(0, MAX_RESULTS);
    const out: RowItem[] = [];
    const walk = (nodes: TreeNode[], depth: number) => {
      for (const n of nodes) {
        out.push({ page: n.page, depth, parent: n.children.length > 0 });
        if (open.has(n.page.id)) walk(n.children, depth + 1);
      }
    };
    walk(tree, 0);
    return out;
  }, [query, pages, tree, open]);

  const toggle = (id: string, force?: boolean) => {
    const next = new Set(open);
    if (force ?? !open.has(id)) next.add(id);
    else next.delete(id);
    setOpen(next);
  };
  const choose = (r: RowItem) => (r.page.kind === "folder" ? toggle(r.page.id) : onPick(r.page.id));
  const current = rows.findIndex((r) => r.page.id === at);

  const onKey = (e: KeyboardEvent) => {
    const row = rows[current];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const next = rows[Math.max(0, Math.min(rows.length - 1, current < 0 ? 0 : current + (e.key === "ArrowDown" ? 1 : -1)))];
      if (!next) return;
      setAt(next.page.id);
      requestAnimationFrame(() => list.current?.querySelector(".page-node.at")?.scrollIntoView({ block: "nearest" }));
    } else if (e.key === "Enter") {
      const pick = row ?? (query ? rows[0] : undefined);
      if (pick) choose(pick);
    } else if (!query && row?.parent && (e.key === "ArrowRight" || e.key === "ArrowLeft")) toggle(row.page.id, e.key === "ArrowRight");
    else return;
    e.preventDefault();
  };

  return (
    <div onKeyDown={onKey}>
      <input
        className="picker-input input"
        autoFocus
        placeholder={t("Chercher une page…")}
        aria-label={t("Chercher une page…")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(null);
        }}
      />
      <div className="page-tree" role="tree" aria-label={t("Pages")} ref={list}>
        {!query && (
          <button type="button" role="treeitem" aria-selected={value === null} className={`page-node none${value === null ? " on" : ""}`} onClick={() => onPick(null)}>
            <span className="page-node-space" />
            {t("Aucune page")}
          </button>
        )}
        {rows.map((r) => {
          const { page: p } = r;
          const isOpen = open.has(p.id);
          return (
            <div
              key={p.id}
              role="treeitem"
              aria-level={r.depth + 1}
              aria-selected={p.id === value}
              aria-expanded={r.parent ? isOpen : undefined}
              className={`page-node${p.id === value ? " on" : ""}${p.id === at ? " at" : ""}${p.kind === "folder" ? " folder" : ""}`}
              style={{ paddingLeft: 4 + r.depth * 16 }}
              onClick={() => choose(r)}
            >
              {r.parent ? (
                <button
                  type="button"
                  tabIndex={-1}
                  className="twisty"
                  aria-label={isOpen ? t("Replier") : t("Déplier")}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(p.id);
                  }}
                >
                  <Icon name={isOpen ? "chevronDown" : "chevronRight"} size={12} />
                </button>
              ) : (
                <span className="page-node-space" />
              )}
              <PageIcon icon={p.icon} fallback={kindIcon(p.kind)} size={14} />
              <span className="page-node-title">{displayTitle(p)}</span>
              {r.path && <span className="page-node-path">{r.path}</span>}
              {p.id === value && <Icon name="check" size={13} />}
            </div>
          );
        })}
        {rows.length === 0 && <p className="muted small pad">{query ? t("Aucune page trouvée.") : t("Aucune page pour l'instant.")}</p>}
      </div>
    </div>
  );
}
