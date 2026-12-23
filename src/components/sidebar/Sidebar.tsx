import { PageIcon } from "../common/PageIcon";
import { useEffect, useMemo, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { moduleDef, moveModule, toggleModule, usePrefs, zoneModules, type SidebarModuleId, type SidebarZone } from "../../stores/prefs";
import { shortcutLabel } from "../../stores/shortcutKeys";
import { useAgenda } from "../../stores/agenda";
import { CategoryIcon } from "../categories/CategoryPicker";
import { useCategories } from "../../stores/categories";
import { taskGroup } from "../agenda/dates";
import { api } from "../../api";
import type { PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { buildTree, displayTitle, isSelfOrDescendant, type TreeNode } from "../../stores/tree";
import { movePages } from "../../stores/movePages";
import { selectedPages, usePageSelection } from "../../stores/pageSelection";
import { duplicatePage } from "../../stores/duplicate";
import { askMove } from "../common/MoveDialog";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon, kindIcon } from "../common/Icon";
import { openWeeklyReview } from "../../stores/review";
import { openTemplatePicker } from "../common/TemplatePicker";
import { VaultSwitcher } from "./VaultSwitcher";
import { openImportDialog } from "../common/ImportDialog";
import { askText } from "../common/prompt";
import { clipUrl } from "../../stores/webClip";
import { openJournal } from "../../stores/journal";
import { useUpdates } from "../../stores/updates";
import { findJournal } from "../home/format";
import { plural, t as tl } from "../../i18n";

export async function createDatabase(parentId: string | null) {
  const { upsertPage, openPage, fail } = useApp.getState();
  try {
    const db = await api.dbCreate(parentId, "");
    upsertPage(db.page);
    openPage(db.page.id);
  } catch (e) {
    fail(e);
  }
}

async function askClipUrl() {
  const url = await askText({ title: tl("Enregistrer une page web"), label: tl("Adresse"), placeholder: "https://…", confirmLabel: tl("Enregistrer") });
  if (url?.trim()) void clipUrl(url);
}

type DropPos = "before" | "inside" | "after";

export function Sidebar() {
  const { pages, view, vault, openPage, createPage, setView, setSearchOpen } = useApp();
  const { tasks, loadTasks } = useAgenda();
  const { categories, addClassics } = useCategories();
  const [catsOpen, setCatsOpen] = useState(() => localStorage.getItem("carnet.catsOpen") !== "0");
  useEffect(() => {
    if (!vault) return;
    loadTasks();
    // Charge les catégories et propriétés, après avoir créé les classiques au premier passage.
    addClassics();
  }, [vault?.path, loadTasks, addClassics]); // eslint-disable-line react-hooks/exhaustive-deps
  const dueNow = tasks.filter((t) => !t.done && ["overdue", "today"].includes(taskGroup(t.due))).length;
  const tree = useMemo(() => buildTree(pages), [pages]);
  const favorites = pages.filter((p) => p.isFavorite && p.trashedAt === null);
  const recent = useMemo(
    () =>
      pages
        .filter((p) => p.trashedAt === null && p.kind !== "folder" && !p.isTemplate)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 5),
    [pages],
  );
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ x: number; y: number; page: PageMeta } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newMenu, setNewMenu] = useState<{ x: number; y: number } | null>(null);
  const newItems: MenuItem[] = [
    { icon: "page", label: tl("Page vide"), onClick: () => createPage(null) },
    { icon: "folder", label: tl("Dossier"), onClick: () => createPage(null, "folder") },
    { icon: "table", label: tl("Base de données"), onClick: () => createDatabase(null) },
    { icon: "pen", label: tl("Dessin"), onClick: () => createPage(null, "drawing") },
    { icon: "mindmap", label: tl("Carte mentale"), onClick: () => createPage(null, "mindmap") },
    { icon: "template", label: tl("Depuis un modèle…"), onClick: openTemplatePicker },
    { icon: "calendar", label: tl("Revue de la semaine"), onClick: () => void openWeeklyReview() },
    { icon: "globe", label: tl("Page web (adresse)…"), onClick: () => void askClipUrl() },
    { icon: "download", label: tl("Importer (Notion, Obsidian, Markdown, CSV)…"), onClick: openImportDialog },
  ];

  const toggle = (id: string, force?: boolean) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (force ?? !n.has(id)) n.add(id);
      else n.delete(id);
      return n;
    });

  const activeId = view.kind === "page" ? view.id : null;
  const { sidebar: layout, setSidebar } = usePrefs();
  const [modMenu, setModMenu] = useState<{ x: number; y: number; id: SidebarModuleId } | null>(null);
  const visible = (zone: SidebarZone) => zoneModules(layout, zone).filter((id) => !layout.hidden.includes(id));
  const ctx = (id: SidebarModuleId) => (e: MouseEvent) => {
    e.preventDefault();
    setModMenu({ x: e.clientX, y: e.clientY, id });
  };
  const navBtn = (id: SidebarModuleId, active: boolean, onClick: () => void, extra?: ReactNode) => {
    const m = moduleDef(id);
    return (
      <button key={id} className={`side-btn${active ? " active" : ""}`} onClick={onClick} onContextMenu={ctx(id)}>
        <Icon name={m.icon} className="ico" /> {m.label}
        {extra}
      </button>
    );
  };

  const render = (id: SidebarModuleId): ReactNode => {
    switch (id) {
      case "search":
        return navBtn(id, false, () => setSearchOpen(true), shortcutLabel("search") && <kbd>{shortcutLabel("search")}</kbd>);
      case "new":
        return (
          <div key={id} className="side-split" onContextMenu={ctx(id)}>
            <button className="side-btn grow" onClick={() => createPage(null)}>
              <Icon name="plus" className="ico" /> {tl("Nouvelle page")}
            </button>
            <button
              className="side-btn narrow-btn"
              title={tl("Modèles et import")}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setNewMenu({ x: r.left - 180, y: r.bottom + 4 });
              }}
            >
              <Icon name="chevronDown" size={14} />
            </button>
          </div>
        );
      case "home":
        return navBtn(id, view.kind === "home", () => setView({ kind: "home" }));
      case "journal":
        return navBtn(id, !!activeId && findJournal(pages)?.id === activeId, () => void openJournal());
      case "tasks":
        return navBtn(
          id,
          view.kind === "tasks",
          () => setView({ kind: "tasks" }),
          layout.taskBadge && dueNow > 0 && (
            <span className="side-count" title={tl("En retard ou pour aujourd'hui")}>
              {dueNow}
            </span>
          ),
        );
      case "calendar":
        return navBtn(id, view.kind === "calendar", () => setView({ kind: "calendar" }));
      case "graph":
        return navBtn(id, view.kind === "graph", () => setView({ kind: "graph" }));
      case "trash":
        return navBtn(id, view.kind === "trash", () => setView({ kind: "trash" }));
      case "favorites":
        return (
          favorites.length > 0 && (
            <section key={id}>
              <h4 className="side-heading" onContextMenu={ctx(id)}>
                {tl("Favoris")}
              </h4>
              {favorites.map((p) => (
                <button
                  key={p.id}
                  className={`tree-row${activeId === p.id ? " active" : ""}`}
                  onClick={() => openPage(p.id)}
                  style={{ paddingLeft: 12 }}
                >
                  <span className="tree-icon"><PageIcon icon={p.icon} fallback="star" size={14} /></span>
                  <span className="tree-title">{displayTitle(p)}</span>
                </button>
              ))}
            </section>
          )
        );
      case "recent":
        return (
          recent.length > 0 && (
            <section key={id}>
              <h4 className="side-heading" onContextMenu={ctx(id)}>
                {tl("Récents")}
              </h4>
              {recent.map((p) => (
                <button
                  key={p.id}
                  className={`tree-row${activeId === p.id ? " active" : ""}`}
                  onClick={() => openPage(p.id)}
                  style={{ paddingLeft: 12 }}
                >
                  <span className="tree-icon"><PageIcon icon={p.icon} fallback={kindIcon(p.kind)} size={14} /></span>
                  <span className="tree-title">{displayTitle(p)}</span>
                </button>
              ))}
            </section>
          )
        );
      case "categories":
        return (
          categories.length > 0 && (
            <section key={id}>
              <button
                className="side-heading side-toggle"
                aria-expanded={catsOpen}
                onContextMenu={ctx(id)}
                onClick={() => {
                  localStorage.setItem("carnet.catsOpen", catsOpen ? "0" : "1");
                  setCatsOpen(!catsOpen);
                }}
              >
                {tl("Catégories")} <Icon name={catsOpen ? "chevronDown" : "chevronRight"} size={11} />
              </button>
              {catsOpen &&
                categories.map((c) => (
                  <button
                    key={c.id}
                    className={`tree-row${view.kind === "category" && view.id === c.id ? " active" : ""}`}
                    style={{ paddingLeft: 12 }}
                    onClick={() => setView({ kind: "category", id: c.id })}
                  >
                    <span className="tree-icon">
                      <CategoryIcon c={c} />
                    </span>
                    <span className="tree-title">{c.name}</span>
                    {layout.categoryCounts && <span className="tree-count">{c.pages + c.tasks + c.events || ""}</span>}
                  </button>
                ))}
            </section>
          )
        );
      case "pages":
        return (
          <section key={id}>
            <h4 className="side-heading" onContextMenu={ctx(id)}>
              {tl("Pages")}
            </h4>
            <SelectedPages />
            <RootDropZone />
            {tree.length === 0 && <p className="muted small pad">{tl("Aucune page. Crée la première !")}</p>}
            <div role="tree" aria-label={tl("Pages")} aria-multiselectable="true">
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
            </div>
          </section>
        );
    }
  };

  const top = visible("top");
  const modItems: MenuItem[] = modMenu
    ? [
        { icon: "eyeOff", label: tl("Masquer « {0} »", moduleDef(modMenu.id).label), onClick: () => setSidebar(toggleModule(layout, modMenu.id, false)) },
        { icon: "arrowUp", label: tl("Monter"), onClick: () => setSidebar(moveModule(layout, modMenu.id, -1)) },
        { icon: "arrowDown", label: tl("Descendre"), onClick: () => setSidebar(moveModule(layout, modMenu.id, 1)) },
        ...(modMenu.id === "pages"
          ? [
              { icon: "sort" as const, label: tl("Trier les pages de A à Z"), onClick: () => void sortChildren(null) },
              ...(expanded.size ? [{ icon: "collapse" as const, label: tl("Tout replier"), onClick: () => setExpanded(new Set()) }] : []),
            ]
          : []),
        { icon: "settings", label: tl("Personnaliser la barre latérale…"), onClick: () => setView({ kind: "settings", tab: "sidebar" }) },
      ]
    : [];

  return (
    <aside className="sidebar">
      <VaultSwitcher />
      {top.length > 0 && <nav className="sidebar-actions">{top.map(render)}</nav>}

      <div className="sidebar-scroll">{visible("middle").map(render)}</div>

      <UpdateNotice />
      <nav className="sidebar-footer">
        {visible("bottom").map(render)}
        <button
          className={`side-btn${view.kind === "settings" ? " active" : ""}`}
          onClick={() => setView({ kind: "settings" })}
          onContextMenu={(e) => {
            e.preventDefault();
            setView({ kind: "settings", tab: "sidebar" });
          }}
        >
          <Icon name="settings" className="ico" /> {tl("Paramètres")}
        </button>
      </nav>

      {newMenu && <ContextMenu {...newMenu} items={newItems} onClose={() => setNewMenu(null)} />}
      {modMenu && <ContextMenu x={modMenu.x} y={modMenu.y} items={modItems} onClose={() => setModMenu(null)} />}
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

/** Annonce discrète d'une nouvelle version, masquable jusqu'à la suivante. */
function UpdateNotice() {
  const { latest, dismissed, dismiss } = useUpdates();
  const on = usePrefs((s) => s.checkUpdates);
  const setView = useApp((s) => s.setView);
  if (!on || !latest || latest === dismissed) return null;
  return (
    <div className="update-notice" role="status">
      <button className="side-btn grow" onClick={() => setView({ kind: "settings", tab: "about" })}>
        <Icon name="download" className="ico" /> {tl("Version {0} disponible", latest)}
      </button>
      <button className="icon-btn tiny" title={tl("Masquer")} aria-label={tl("Masquer")} onClick={dismiss}>
        <Icon name="close" size={13} />
      </button>
    </div>
  );
}

/** Actions sur les pages sélectionnées. */
function selectionItems(): MenuItem[] {
  return [
    { icon: "move", label: tl("Déplacer vers…"), onClick: () => askMove(...selectedPages()) },
    { icon: "trash", label: tl("Mettre à la corbeille"), danger: true, onClick: trashSelected },
  ];
}

function trashSelected() {
  const ids = selectedPages();
  usePageSelection.getState().clear();
  if (ids.length) void useApp.getState().trashPages(ids);
}

/** Bandeau au-dessus de l'arbre tant que des pages sont sélectionnées. */
function SelectedPages() {
  const { ids, clear } = usePageSelection();
  const pages = useApp((s) => s.pages);
  const count = pages.filter((p) => ids.has(p.id) && p.trashedAt === null).length;
  useEffect(() => {
    if (!count) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector(".modal, .menu")) return;
      const inTree = (e.target as HTMLElement | null)?.closest?.("[role=treeitem]");
      if (e.key === "Escape") clear();
      else if (e.key === "Delete" && inTree) trashSelected();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, clear]);
  if (!count) return null;
  return (
    <div className="pages-selected" role="status">
      <span>{plural(count, "{0} page sélectionnée", "{0} pages sélectionnées")}</span>
      <button className="icon-btn tiny" title={tl("Déplacer vers…")} aria-label={tl("Déplacer vers…")} onClick={() => askMove(...selectedPages())}>
        <Icon name="move" size={14} />
      </button>
      <button className="icon-btn tiny" title={tl("Mettre à la corbeille")} aria-label={tl("Mettre à la corbeille")} onClick={trashSelected}>
        <Icon name="trash" size={14} />
      </button>
      <button className="icon-btn tiny" title={tl("Désélectionner (Échap)")} aria-label={tl("Désélectionner (Échap)")} onClick={clear}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

function PageMenu({
  x, y, page, onClose, onRename, onChildCreated,
}: { x: number; y: number; page: PageMeta; onClose: () => void; onRename: () => void; onChildCreated: () => void }) {
  const { createPage, trashPage, upsertPage, fail, pages } = useApp();
  // Clic droit dans une sélection : le menu vaut pour toutes ses pages.
  const chosen = usePageSelection((s) => s.ids);
  if (chosen.size > 1 && chosen.has(page.id)) return <ContextMenu x={x} y={y} items={selectionItems()} onClose={onClose} />;
  const childCount = pages.filter((p) => p.parentId === page.id && p.trashedAt === null).length;
  const items: MenuItem[] = [
    ...(page.kind !== "document" && page.kind !== "folder"
      ? []
      : [
          { icon: "page" as const, label: page.kind === "folder" ? tl("Nouvelle page dans le dossier") : tl("Nouvelle sous-page"), onClick: () => createPage(page.id).then(onChildCreated) },
          { icon: "folder" as const, label: tl("Nouveau dossier ici"), onClick: () => createPage(page.id, "folder").then(onChildCreated) },
          { icon: "table" as const, label: tl("Nouvelle base de données ici"), onClick: () => createDatabase(page.id).then(onChildCreated) },
          { icon: "pen" as const, label: tl("Nouveau dessin ici"), onClick: () => createPage(page.id, "drawing").then(onChildCreated) },
          { icon: "mindmap" as const, label: tl("Nouvelle carte mentale ici"), onClick: () => createPage(page.id, "mindmap").then(onChildCreated) },
        ]),
    { icon: "rename", label: tl("Renommer"), onClick: onRename },
    { icon: "move", label: tl("Déplacer vers…"), onClick: () => askMove(page.id) },
    ...(page.isLocked || page.kind === "folder" ? [] : [{ icon: "copy" as const, label: tl("Dupliquer"), onClick: () => void duplicatePage(page.id) }]),
    ...(childCount > 1 ? [{ icon: "sort" as const, label: tl("Trier les sous-pages de A à Z"), onClick: () => void sortChildren(page.id) }] : []),
    {
      icon: "star",
      label: page.isFavorite ? tl("Retirer des favoris") : tl("Ajouter aux favoris"),
      onClick: () => api.pageSetFavorite(page.id, !page.isFavorite).then(upsertPage).catch(fail),
    },
    { icon: "check", label: tl("Sélectionner (Ctrl clic)"), onClick: () => usePageSelection.getState().toggle(page.id, [], false) },
    { icon: "trash", label: tl("Mettre à la corbeille"), danger: true, onClick: () => trashPage(page.id) },
  ];
  return <ContextMenu x={x} y={y} items={items} onClose={onClose} />;
}

/** Range les enfants vivants de `parentId` par ordre alphabétique, dossiers en tête. */
async function sortChildren(parentId: string | null) {
  const { pages, refreshPages, toast, fail } = useApp.getState();
  const kids = pages
    .filter((p) => p.parentId === parentId && p.trashedAt === null)
    .sort(
      (a, b) =>
        Number(b.kind === "folder") - Number(a.kind === "folder") ||
        displayTitle(a).localeCompare(displayTitle(b), "fr", { numeric: true, sensitivity: "base" }),
    );
  try {
    await api.pageReorder(parentId, kids.map((p) => p.id));
    await refreshPages();
    toast(tl("Pages triées de A à Z"));
  } catch (e) {
    fail(e);
  }
}

const DRAG_TYPE = "application/x-carnet-page";

/** Pages déposées : celle qu'on tenait, ou toute la sélection si elle en faisait partie. */
function draggedPages(e: DragEvent): string[] {
  const id = e.dataTransfer.getData(DRAG_TYPE);
  if (!id) return [];
  const { ids, clear } = usePageSelection.getState();
  const list = ids.has(id) ? selectedPages() : [id];
  clear();
  return list;
}

const treeRows = () => [...document.querySelectorAll<HTMLElement>(".sidebar .tree-row[role=treeitem]")];

function RootDropZone() {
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
        const ids = draggedPages(e);
        if (ids.length) void movePages(ids, null);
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
  const { pages, openPage, createPage, upsertPage, fail } = useApp();
  const selected = usePageSelection((s) => s.ids.has(node.page.id));
  const select = (range: boolean) => usePageSelection.getState().toggle(p.id, treeRows().map((r) => r.dataset.pageId!), range);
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
    const ids = draggedPages(e);
    if (!ids.length || ids.some((id) => isSelfOrDescendant(pages, id, p.id))) return;
    if (pos === "inside") {
      toggle(p.id, true);
      void movePages(ids, p.id);
      return;
    }
    const siblings = pages
      .filter((x) => x.parentId === p.parentId && x.trashedAt === null && !ids.includes(x.id))
      .sort((a, b) => a.position - b.position);
    const next = siblings[siblings.findIndex((x) => x.id === p.id) + 1];
    void movePages(ids, p.parentId, pos === "before" ? p.id : (next?.id ?? null));
  };

  const commitRename = (title: string) => {
    setRenaming(null);
    if (title !== p.title) api.pageRename(p.id, title).then(upsertPage).catch(fail);
  };

  return (
    <>
      <div
        className={`tree-row${activeId === p.id ? " active" : ""}${selected ? " selected" : ""}${drop ? ` drop-${drop}` : ""}`}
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
        onMouseDown={(e) => e.shiftKey && e.preventDefault()} // pas de texte surligné
        onClick={(e) => {
          if (e.shiftKey || e.ctrlKey || e.metaKey) return select(e.shiftKey);
          usePageSelection.getState().clear();
          openPage(p.id);
          if (p.kind === "folder") toggle(p.id, true);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!selected) usePageSelection.getState().clear();
          onMenu(e, p);
        }}
        onDoubleClick={(e) => !e.ctrlKey && !e.metaKey && !e.shiftKey && setRenaming(p.id)}
        tabIndex={renaming === p.id ? -1 : 0}
        role="treeitem"
        aria-level={depth + 1}
        aria-selected={selected || activeId === p.id}
        aria-expanded={node.children.length ? isOpen : undefined}
        data-page-id={p.id}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          const rows = treeRows;
          const focusRow = (el?: HTMLElement | null) => el && (e.preventDefault(), el.focus(), el.scrollIntoView({ block: "nearest" }));
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            const list = rows();
            focusRow(list[list.indexOf(e.currentTarget) + (e.key === "ArrowDown" ? 1 : -1)]);
          } else if (e.key === "ArrowRight" && node.children.length) {
            e.preventDefault();
            if (!isOpen) toggle(p.id, true);
            else focusRow(rows()[rows().indexOf(e.currentTarget) + 1]);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            if (isOpen && node.children.length) toggle(p.id, false);
            else if (p.parentId) focusRow(document.querySelector<HTMLElement>(`.sidebar .tree-row[data-page-id="${p.parentId}"]`));
          } else if (e.key === " ") {
            e.preventDefault();
            select(e.shiftKey);
          } else if (e.key === "Enter") {
            e.preventDefault();
            openPage(p.id);
          } else if (e.key === "F2") {
            e.preventDefault();
            setRenaming(p.id);
          }
        }}
      >
        {node.children.length > 0 ? (
          <button
            tabIndex={-1}
            className="twisty"
            aria-label={isOpen ? tl("Replier") : tl("Déplier")}
            onClick={(e) => {
              e.stopPropagation();
              toggle(p.id);
            }}
          >
            <Icon name={isOpen ? "chevronDown" : "chevronRight"} size={13} />
          </button>
        ) : (
          <span className="twisty-space" />
        )}
        <span className="tree-icon"><PageIcon icon={p.icon} fallback={kindIcon(p.kind)} size={15} /></span>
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
        {p.isLocked && <Icon name="lock" size={12} className="tree-lock" />}
        <span className="tree-actions">
          <button
            title={tl("Options")}
            onClick={(e) => {
              e.stopPropagation();
              onMenu(e, p);
            }}
          >
            <Icon name="more" size={15} />
          </button>
          <button
            title={tl("Nouvelle sous-page")}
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
