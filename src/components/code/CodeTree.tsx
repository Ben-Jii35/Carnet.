import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useCode, type CodeSite } from "../../stores/code";
import { t } from "../../i18n";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon, type IconName } from "../common/Icon";
import { isHtml, isInside, joinPath, nameOf, parentOf, treeRows, type TreeRow } from "./model";
import { createEntry, deleteEntry, droppedFiles, entryItems, importInto, moveEntry } from "./ops";

const CODE_DRAG = "application/x-carnet-code";
const NONE: ReadonlySet<string> = new Set();

export const fileIcon = (path: string): IconName =>
  /\.(png|jpe?g|gif|webp|svg|avif|ico|bmp)$/i.test(path) ? "image" : isHtml(path) ? "globe" : /\.(md|txt|csv|pdf)$/i.test(path) ? "page" : /\.(json|ya?ml|toml|ini|env)$/i.test(path) ? "settings" : /\.(css|scss|less)$/i.test(path) ? "palette" : /\.\w+$/.test(path) ? "code" : "file";

/** Ce qui se glisse : une entrée du même dossier de code, ou des fichiers de l'ordinateur. */
export const acceptsCode = (e: DragEvent) => e.dataTransfer.types.includes(CODE_DRAG) || e.dataTransfer.types.includes("Files");

/** Dépose dans `folder` (« » : la racine du dossier de code). */
export function dropInCode(e: DragEvent, pageId: string, folder: string) {
  e.preventDefault();
  e.stopPropagation();
  const raw = e.dataTransfer.getData(CODE_DRAG);
  if (!raw) return void droppedFiles(e.dataTransfer).then((files) => importInto(pageId, folder, files));
  const from = JSON.parse(raw) as { pageId: string; path: string };
  if (from.pageId !== pageId || parentOf(from.path) === folder || isInside(folder, from.path)) return;
  void moveEntry(pageId, from.path, joinPath(folder, nameOf(from.path)));
}

/** Fichiers et dossiers d'un dossier de code. Les mêmes lignes dans la barre latérale et dans l'explorateur. */
export function CodeTree({ pageId, site, depth = 0 }: { pageId: string; site: CodeSite; depth?: number }) {
  const paths = useCode((s) => s.trees[pageId]);
  const closed = useCode((s) => s.closed[pageId] ?? NONE);
  const active = useCode((s) => s.active[pageId]);
  const editing = useCode((s) => (s.editing?.pageId === pageId && s.editing.site === site ? s.editing : null));
  const { open, toggle, edit } = useCode.getState();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  if (!paths) return null;
  const rows = treeRows(paths, closed);

  const onKey = (e: KeyboardEvent<HTMLElement>, r: TreeRow) => {
    if (e.target !== e.currentTarget) return;
    const all = [...(e.currentTarget.closest("[role=tree]")?.querySelectorAll<HTMLElement>("[role=treeitem]") ?? [])];
    const step = (n: number) => all[all.indexOf(e.currentTarget) + n]?.focus();
    const isOpen = r.folder && !closed.has(r.path);
    if (e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowUp") step(-1);
    else if (e.key === "ArrowRight" && r.folder) isOpen ? step(1) : toggle(pageId, r.path, true);
    else if (e.key === "ArrowLeft") {
      if (isOpen) toggle(pageId, r.path, false);
      else {
        // Vers le dossier qui contient cette ligne ; à la racine, vers le dossier de code.
        const level = Number(e.currentTarget.getAttribute("aria-level"));
        all.slice(0, all.indexOf(e.currentTarget)).reverse().find((x) => Number(x.getAttribute("aria-level")) < level)?.focus();
      }
    } else if (e.key === "Enter" || e.key === " ") r.folder ? toggle(pageId, r.path) : open(pageId, r.path);
    else if (e.key === "F2") edit({ pageId, site, kind: "rename", path: r.path });
    else if (e.key === "Delete") void deleteEntry(pageId, r.path);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const indent = (d: number) => ({ paddingLeft: 4 + (depth + d) * 14 });
  /** Ligne de saisie d'un nouvel élément, en tête du dossier qui le reçoit. */
  const creating = (folder: string, d: number) =>
    editing && editing.kind !== "rename" && editing.path === folder ? (
      <div key="nouveau" className="tree-row code-row" style={indent(d)}>
        <span className="twisty-space" />
        <span className="tree-icon">
          <Icon name={editing.kind === "folder" ? "folder" : "file"} size={14} />
        </span>
        <NameInput
          label={editing.kind === "folder" ? t("Nom du dossier") : t("Nom du fichier")}
          onDone={(name) => {
            edit(null);
            if (name) void createEntry(pageId, folder, name, editing.kind as "file" | "folder");
          }}
        />
      </div>
    ) : null;

  return (
    <>
      {creating("", 0)}
      {rows.flatMap((r) => {
        const isOpen = r.folder && !closed.has(r.path);
        const renaming = editing?.kind === "rename" && editing.path === r.path;
        const target = r.folder ? r.path : parentOf(r.path);
        return [
          <div
            key={`${r.folder ? "d" : "f"}:${r.path}`}
            className={`tree-row code-row${!r.folder && r.path === active ? " active" : ""}${over && isInside(r.path, over) ? " drop-inside" : ""}`}
            style={indent(r.depth)}
            role="treeitem"
            aria-level={depth + r.depth + 1}
            aria-expanded={r.folder ? isOpen : undefined}
            aria-selected={!r.folder && r.path === active}
            tabIndex={renaming ? -1 : 0}
            title={r.path}
            draggable={!renaming}
            onDragStart={(e) => {
              e.stopPropagation();
              e.dataTransfer.setData(CODE_DRAG, JSON.stringify({ pageId, path: r.path }));
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (!acceptsCode(e)) return;
              e.preventDefault();
              e.stopPropagation();
              setOver(target);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              setOver(null);
              if (acceptsCode(e)) dropInCode(e, pageId, target);
            }}
            onClick={() => (r.folder ? toggle(pageId, r.path) : open(pageId, r.path))}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMenu({ x: e.clientX, y: e.clientY, items: entryItems(pageId, r.path, r.folder, site) });
            }}
            onKeyDown={(e) => onKey(e, r)}
          >
            {r.folder ? (
              <span className="twisty">
                <Icon name={isOpen ? "chevronDown" : "chevronRight"} size={13} />
              </span>
            ) : (
              <span className="twisty-space" />
            )}
            <span className="tree-icon">
              <Icon name={r.folder ? "folder" : fileIcon(r.path)} size={14} />
            </span>
            {renaming ? (
              <NameInput
                label={t("Nouveau nom")}
                initial={r.name}
                onDone={(name) => {
                  edit(null);
                  if (name && name !== r.name) void moveEntry(pageId, r.path, joinPath(parentOf(r.path), name));
                }}
              />
            ) : (
              <span className="tree-title">{r.name}</span>
            )}
            <span className="tree-actions">
              <button
                tabIndex={-1}
                title={t("Options")}
                aria-label={t("Options de {0}", r.name)}
                onClick={(e) => {
                  e.stopPropagation();
                  const b = e.currentTarget.getBoundingClientRect();
                  setMenu({ x: b.left, y: b.bottom + 4, items: entryItems(pageId, r.path, r.folder, site) });
                }}
              >
                <Icon name="more" size={14} />
              </button>
            </span>
          </div>,
          isOpen ? creating(r.path, r.depth + 1) : null,
        ];
      })}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </>
  );
}

/** Nom saisi sur place, comme dans un explorateur de fichiers. Un « / » crée les dossiers en chemin. */
function NameInput({ label, initial = "", onDone }: { label: string; initial?: string; onDone: (name: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name?.trim() || null);
  };
  useEffect(() => {
    const el = ref.current!;
    el.focus();
    // Le nom sans son extension : c'est lui qu'on change le plus souvent.
    const dot = initial.lastIndexOf(".");
    el.setSelectionRange(0, dot > 0 ? dot : initial.length);
    el.scrollIntoView({ block: "nearest" });
  }, [initial]);
  return (
    <input
      ref={ref}
      className="tree-rename"
      aria-label={label}
      defaultValue={initial}
      spellCheck={false}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => finish(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(e.currentTarget.value);
        else if (e.key === "Escape") finish(null);
      }}
    />
  );
}
