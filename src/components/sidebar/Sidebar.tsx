import { useMemo, useState, type DragEvent, type MouseEvent } from "react";
import { api } from "../../api";
import type { PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { buildTree, displayTitle, isSelfOrDescendant, type TreeNode } from "../../stores/tree";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon } from "../common/Icon";
import { VaultSwitcher } from "./VaultSwitcher";

type DropPos = "before" | "inside" | "after";

export function Sidebar() {
  const { pages, view, openPage, createPage, setView, setSearchOpen } = useApp();
  const tree = useMemo(() => buildTree(pages), [pages]);
  const favorites = pages.filter((p) => p.isFavorite && p.trashedAt === null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ x: number; y: number; page: PageMeta } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const toggle = (id: string, force?: boolean) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (force ?? !n.has(id)) n.add(id);
      else n.delete(id);
      return n;
    });

  const activeId = view.kind === "page" ? view.id : null;

  return (
    <aside className="sidebar">
      <VaultSwitcher />
      <nav className="sidebar-actions">
        <button className="side-btn" onClick={() => setSearchOpen(true)}>
          <Icon name="search" className="ico" /> Rechercher <kbd>Ctrl K</kbd>
        </button>
        <button className="side-btn" onClick={() => createPage(null)}>
          <Icon name="plus" className="ico" /> Nouvelle page
        </button>
      </nav>

      <div className="sidebar-scroll">
        {favorites.length > 0 && (
          <section>
            <h4 className="side-heading">Favoris</h4>
            {favorites.map((p) => (
              <button
                key={p.id}
                className={`tree-row${activeId === p.id ? " active" : ""}`}
                onClick={() => openPage(p.id)}
                style={{ paddingLeft: 12 }}
              >
                <span className="tree-icon">{p.icon ?? <Icon name="star" size={14} />}</span>
                <span className="tree-title">{displayTitle(p)}</span>
              </button>
            ))}
          </section>
        )}
        <section>
          <h4 className="side-heading">Pages</h4>
          <RootDropZone />
          {tree.length === 0 && <p className="muted small pad">Aucune page. Crée la première !</p>}
          {tree.map((n) => (
            <TreeItem
              key={n.page.id}
              node={n}
              depth={0}
              expanded={expanded}
              toggle={toggle}
              activeId={activeId}
              renaming={renaming}
              setRenaming={setRenaming}
              onMenu={(e, page) => setMenu({ x: e.clientX, y: e.clientY, page })}
            />
          ))}
        </section>
      </div>

      <nav className="sidebar-footer">
        <button className={`side-btn${view.kind === "trash" ? " active" : ""}`} onClick={() => setView({ kind: "trash" })}>
          <Icon name="trash" className="ico" /> Corbeille
        </button>
        <button
          className={`side-btn${view.kind === "settings" ? " active" : ""}`}
          onClick={() => setView({ kind: "settings" })}
        >
          <Icon name="settings" className="ico" /> Réglages
        </button>
      </nav>

      {menu && (
        <PageMenu
          {...menu}
          onClose={() => setMenu(null)}
          onRename={() => setRenaming(menu.page.id)}
          onChildCreated={() => toggle(menu.page.id, true)}
        />
      )}
    </aside>
  );
}

function PageMenu({
  x, y, page, onClose, onRename, onChildCreated,
}: { x: number; y: number; page: PageMeta; onClose: () => void; onRename: () => void; onChildCreated: () => void }) {
  const { createPage, trashPage, upsertPage, fail } = useApp();
  const items: MenuItem[] = [
    { label: "Nouvelle sous-page", onClick: () => createPage(page.id).then(onChildCreated) },
    { label: "Renommer", onClick: onRename },
    {
      label: page.isFavorite ? "Retirer des favoris" : "Ajouter aux favoris",
      onClick: () => api.pageSetFavorite(page.id, !page.isFavorite).then(upsertPage).catch(fail),
    },
    { label: "Mettre à la corbeille", danger: true, onClick: () => trashPage(page.id) },
  ];
  return <ContextMenu x={x} y={y} items={items} onClose={onClose} />;
}

const DRAG_TYPE = "application/x-carnet-page";

function RootDropZone() {
  const { pages, refreshPages, fail } = useApp();
  const [over, setOver] = useState(false);
  return (
    <div
      className={`root-drop${over ? " over" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DRAG_TYPE)) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (!id) return;
        const count = pages.filter((p) => p.parentId === null && p.trashedAt === null && p.id !== id).length;
        api.pageMove(id, null, count).then(refreshPages).catch(fail);
      }}
    />
  );
}

function TreeItem(props: {
  node: TreeNode;
  depth: number;
  expanded: Set<string>;
  toggle: (id: string, force?: boolean) => void;
  activeId: string | null;
  renaming: string | null;
  setRenaming: (id: string | null) => void;
  onMenu: (e: MouseEvent, p: PageMeta) => void;
}) {
  const { node, depth, expanded, toggle, activeId, renaming, setRenaming, onMenu } = props;
  const { pages, openPage, createPage, upsertPage, refreshPages, fail } = useApp();
  const [drop, setDrop] = useState<DropPos | null>(null);
  const p = node.page;
  const isOpen = expanded.has(p.id);

  const posFromEvent = (e: DragEvent): DropPos => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    return y < 0.25 ? "before" : y > 0.75 ? "after" : "inside";
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const pos = drop ?? posFromEvent(e);
    setDrop(null);
    const id = e.dataTransfer.getData(DRAG_TYPE);
    if (!id || isSelfOrDescendant(pages, id, p.id)) return;
    let parent: string | null;
    let index: number;
    if (pos === "inside") {
      parent = p.id;
      index = pages.filter((x) => x.parentId === p.id && x.trashedAt === null && x.id !== id).length;
      toggle(p.id, true);
    } else {
      parent = p.parentId;
      const siblings = pages
        .filter((x) => x.parentId === parent && x.trashedAt === null && x.id !== id)
        .sort((a, b) => a.position - b.position);
      index = siblings.findIndex((x) => x.id === p.id) + (pos === "after" ? 1 : 0);
    }
    api.pageMove(id, parent, index).then(refreshPages).catch(fail);
  };

  const commitRename = (title: string) => {
    setRenaming(null);
    if (title !== p.title) api.pageRename(p.id, title).then(upsertPage).catch(fail);
  };

  return (
    <>
      <div
        className={`tree-row${activeId === p.id ? " active" : ""}${drop ? ` drop-${drop}` : ""}`}
        style={{ paddingLeft: 4 + depth * 14 }}
        draggable={renaming !== p.id}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, p.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          setDrop(posFromEvent(e));
        }}
        onDragLeave={() => setDrop(null)}
        onDrop={onDrop}
        onClick={() => openPage(p.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu(e, p);
        }}
        onDoubleClick={() => setRenaming(p.id)}
      >
        <button
          className={`twisty${node.children.length ? "" : " empty"}`}
          aria-label={isOpen ? "Replier" : "Déplier"}
          onClick={(e) => {
            e.stopPropagation();
            toggle(p.id);
          }}
        >
          <Icon name={isOpen ? "chevronDown" : "chevronRight"} size={13} />
        </button>
        <span className="tree-icon">{p.icon ?? <Icon name="page" size={15} />}</span>
        {renaming === p.id ? (
          <input
            className="tree-rename"
            defaultValue={p.title}
            autoFocus
            onFocus={(e) => e.target.select()}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => commitRename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename((e.target as HTMLInputElement).value);
              if (e.key === "Escape") setRenaming(null);
            }}
          />
        ) : (
          <span className="tree-title">{displayTitle(p)}</span>
        )}
        <span className="tree-actions">
          <button
            title="Options"
            onClick={(e) => {
              e.stopPropagation();
              onMenu(e, p);
            }}
          >
            <Icon name="more" size={15} />
          </button>
          <button
            title="Nouvelle sous-page"
            onClick={(e) => {
              e.stopPropagation();
              createPage(p.id).then(() => toggle(p.id, true));
            }}
          >
            <Icon name="plus" size={14} />
          </button>
        </span>
      </div>
      {isOpen &&
        node.children.map((c) => <TreeItem {...props} key={c.page.id} node={c} depth={depth + 1} />)}
    </>
  );
}
