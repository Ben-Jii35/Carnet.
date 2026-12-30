import type { Editor } from "@tiptap/core";
import { Slice } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { useCallback, useRef, useState, type MouseEvent } from "react";
import { t } from "../../i18n";
import { useApp } from "../../stores/app";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon, type IconName } from "../common/Icon";
import { extractBlocksToPage } from "./extractPage";
import { tableToDatabase } from "./tableToDatabase";
import { blocksIn, blockTarget, deleteBlocks, duplicateBlocks, insertLine, kindOf, moveBlocks, rangeAt, setBlockTarget, turnBlocks, type BlockKind, type BlockRange } from "./extensions/BlockActions";

const KINDS: { kind: BlockKind; icon: IconName; label: string }[] = [
  { kind: "text", icon: "text", label: t("Texte") },
  { kind: "h1", icon: "heading1", label: t("Titre 1") },
  { kind: "h2", icon: "heading2", label: t("Titre 2") },
  { kind: "h3", icon: "heading3", label: t("Titre 3") },
  { kind: "bullets", icon: "list", label: t("Liste à puces") },
  { kind: "numbers", icon: "listOrdered", label: t("Liste numérotée") },
  { kind: "tasks", icon: "checkbox", label: t("Cases à cocher") },
  { kind: "quote", icon: "quote", label: t("Citation") },
  { kind: "callout", icon: "info", label: t("Encadré") },
  { kind: "code", icon: "code", label: t("Code") },
];

async function copyBlocks(editor: Editor, r: BlockRange) {
  const { toast, fail } = useApp.getState();
  const { dom, text } = editor.view.serializeForClipboard(new Slice(editor.state.doc.slice(r.from, r.to).content, 0, 0));
  try {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([dom.innerHTML], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
    } catch {
      // Copie enrichie refusée par le système : au moins le texte.
      await navigator.clipboard.writeText(text);
    }
    toast(t("Copié"));
  } catch (e) {
    fail(e);
  }
}

function deleteLabel(editor: Editor, r: BlockRange): string {
  const blocks = blocksIn(editor.state.doc, r);
  if (blocks.length > 1) return t("Supprimer les {0} blocs", blocks.length);
  const name = blocks[0]?.type.name;
  // La poignée porte sur la liste entière : autant le dire avant.
  if (name === "bulletList" || name === "orderedList" || name === "taskList") return t("Supprimer la liste");
  if (name === "databaseBlock") return t("Retirer de la page (la base est gardée)");
  if (name === "canvasBlock") return t("Retirer de la page (l'original est gardé)");
  return name === "columns" ? t("Supprimer les colonnes") : t("Supprimer");
}

interface OpenMenu {
  x: number;
  top: number;
  bottom: number;
  /** L'éditeur avait le curseur : on le lui rend à la fermeture. */
  focused: boolean;
}

/** Menu de la poignée : ouvert par un clic ou un clic droit. */
export function useBlockMenu(editor: Editor | null, pageId: string) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const before = useRef({ open: false, focused: false });
  const last = useRef<BlockRange | null>(null);

  const close = useCallback(() => {
    if (editor && !editor.isDestroyed) {
      last.current = blockTarget(editor.state);
      editor.view.dispatch(setBlockTarget(editor.state.tr, null));
      if (before.current.focused) editor.view.focus();
    }
    setMenu(null);
  }, [editor]);

  const open = (e: MouseEvent<HTMLElement>, pos: number) => {
    e.preventDefault();
    // Second clic sur la poignée : le menu vient d'être fermé.
    if (!editor || (before.current.open && e.type === "click")) return;
    const range = rangeAt(editor.state, pos);
    if (!range) return;
    const box = e.currentTarget.getBoundingClientRect();
    editor.view.dispatch(setBlockTarget(editor.state.tr, range));
    setMenu({ x: box.left, top: box.top, bottom: box.bottom, focused: before.current.focused });
  };

  /** Évènements à poser sur une poignée ; `pos` donne la position de son bloc. */
  const gripProps = (pos: () => number) => ({
    onMouseDown: () => {
      before.current = { open: !!menu, focused: !!menu?.focused || !!editor?.view.hasFocus() };
    },
    onClick: (e: MouseEvent<HTMLElement>) => open(e, pos()),
    onContextMenu: (e: MouseEvent<HTMLElement>) => open(e, pos()),
  });

  const range = menu && editor ? blockTarget(editor.state) : null;
  if (!menu || !editor || !range) return { gripProps, blockMenu: null };

  const { state } = editor;
  const blocks = blocksIn(state.doc, range);
  const kinds = blocks.map(kindOf);
  const current = kinds.every((k) => k === kinds[0]) ? kinds[0] : null;

  // `close` est déjà passé : il a noté les blocs visés, à jour si la page a changé entre-temps.
  const run = (make: (r: BlockRange) => Transaction | null) => () => {
    const tr = last.current && make(last.current);
    if (tr) editor.view.dispatch(tr.setMeta("hideDragHandle", true));
    editor.view.focus();
  };
  const items: MenuItem[] = [
    { icon: "arrowUp", label: t("Ajouter une ligne au-dessus"), onClick: run((r) => insertLine(editor.state, r, -1)) },
    { icon: "arrowDown", label: t("Ajouter une ligne en dessous"), onClick: run((r) => insertLine(editor.state, r, 1)) },
    ...(blocks.length === 1 && blocks[0].type.name === "table" && !useApp.getState().pages.find((p) => p.id === pageId)?.isLocked
      ? [{ icon: "board" as const, label: t("Transformer en base de données"), onClick: () => void tableToDatabase(editor, pageId, blocks[0]) }]
      : []),
    { icon: "copy", label: t("Copier"), onClick: () => last.current && void copyBlocks(editor, last.current) },
    { icon: "plus", label: t("Dupliquer"), onClick: run((r) => duplicateBlocks(editor.state, r)) },
    ...(moveBlocks(state, range, -1) ? [{ icon: "chevronUp" as const, label: t("Monter"), onClick: run((r) => moveBlocks(editor.state, r, -1)) }] : []),
    ...(moveBlocks(state, range, 1) ? [{ icon: "chevronDown" as const, label: t("Descendre"), onClick: run((r) => moveBlocks(editor.state, r, 1)) }] : []),
    { icon: "subpage", label: t("Déplacer dans une nouvelle sous-page"), onClick: () => last.current && void extractBlocksToPage(editor, pageId, last.current) },
    { icon: "trash", label: deleteLabel(editor, range), danger: true, onClick: run((r) => deleteBlocks(editor.state, r)) },
  ];
  const header = kinds.every(Boolean) && (
    <div className="block-kinds" role="group" aria-label={t("Transformer en")}>
      <div className="block-kinds-title">{t("Transformer en")}</div>
      {KINDS.map((k) => (
        <button
          key={k.kind}
          role="menuitemradio"
          aria-checked={current === k.kind}
          className={current === k.kind ? "on" : ""}
          title={k.label}
          aria-label={k.label}
          onClick={() => {
            close();
            if (current !== k.kind) run((r) => turnBlocks(editor.state, r, k.kind))();
          }}
        >
          <Icon name={k.icon} size={17} />
        </button>
      ))}
    </div>
  );
  return { gripProps, blockMenu: <ContextMenu x={menu.x} y={menu.bottom + 4} above={menu.top - 4} header={header} items={items} onClose={close} /> };
}
