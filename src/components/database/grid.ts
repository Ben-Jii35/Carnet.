// Clavier dans un tableau : une cellule choisie se quitte avec les flèches ou Tab, s'ouvre avec Entrée
// ou en tapant, se vide avec Suppr, se copie et se colle.
import type { ClipboardEvent, KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { TITLE } from "./logic";
import { clipboardCells } from "./paste";

const CELL = "td[data-cell]";

const cellOf = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return el?.matches?.(CELL) ? (el as HTMLTableCellElement) : null;
};

/** Cellule voisine ; les lignes de titre, de groupe et de total sont sautées. */
function neighbour(td: HTMLTableCellElement, dx: number, dy: number, wrap = false): HTMLElement | null {
  const line = [...td.parentElement!.querySelectorAll<HTMLElement>(`:scope > ${CELL}`)];
  const x = line.indexOf(td) + dx;
  const rows = [...td.closest("table")!.querySelectorAll<HTMLElement>("tr[data-row]")];
  const y = rows.indexOf(td.parentElement!) + dy;
  if (dy) return rows[y]?.querySelectorAll<HTMLElement>(`:scope > ${CELL}`)[x] ?? null;
  if (line[x]) return line[x];
  if (!wrap) return null;
  const next = rows[y + dx]?.querySelectorAll<HTMLElement>(`:scope > ${CELL}`);
  return next?.[dx > 0 ? 0 : next.length - 1] ?? null;
}

function go(to: HTMLElement | null) {
  to?.focus({ preventScroll: true });
  to?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** Ouvre la cellule comme le ferait un clic. Faux si elle ne se modifie pas. */
function open(td: HTMLElement): boolean {
  const target = td.querySelector<HTMLElement>(td.dataset.cell === TITLE ? ".row-rename" : ".cell-check, .cell-btn, .cell-text:not(.formula, .formula-error)");
  // Le champ doit exister avant la suite : la touche en cours s'y écrit.
  if (target) flushSync(() => target.click());
  return !!target;
}

/** Touche qui écrit un caractère (AltGr compris). */
const types = (e: KeyboardEvent) => (e.key.length === 1 || e.key === "Dead") && ((!e.ctrlKey && !e.metaKey && !e.altKey) || e.getModifierState("AltGraph"));

export interface GridActions {
  /** Des lignes sont cochées : Suppr les concerne. */
  selecting: boolean;
  text: (rowId: string, column: string) => string;
  clear: (rowId: string, column: string) => void;
  paste: (rowId: string, column: string, cells: string[][]) => void;
}

/** À poser sur le `<table>`. */
export function gridEvents(actions: GridActions) {
  const place = (td: HTMLElement) => [td.parentElement!.dataset.row!, td.dataset.cell!] as const;
  return {
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const field = (e.target as HTMLElement).closest?.<HTMLElement>(".cell-input");
      if (field && e.key === "Tab") {
        const td = field.closest<HTMLTableCellElement>(CELL);
        const next = td && neighbour(td, e.shiftKey ? -1 : 1, 0, true);
        if (!next) return;
        e.preventDefault();
        return go(next); // quitter le champ l'enregistre
      }
      const td = cellOf(e.target);
      if (!td) return;
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const step = arrows[e.key];
      if (step && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        go(neighbour(td, ...step));
      } else if (e.key === "Tab") {
        const next = neighbour(td, e.shiftKey ? -1 : 1, 0, true);
        if (!next) return;
        e.preventDefault();
        go(next);
      } else if (e.key === "Enter" || e.key === "F2") {
        e.preventDefault();
        open(td);
      } else if (e.key === "Escape") td.blur();
      else if (e.key === "Delete" || e.key === "Backspace") {
        if (actions.selecting || td.dataset.cell === TITLE) return;
        e.preventDefault();
        actions.clear(...place(td));
      } else if (types(e)) {
        const check = td.querySelector(".cell-check");
        if (check || e.key === " ") {
          e.preventDefault();
          if (!check || e.key === " ") open(td);
        } else if (open(td)) {
          // Ce qu'on tape remplace l'ancienne valeur.
          const input = td.querySelector<HTMLInputElement>(".cell-input");
          input?.select();
        }
      }
    },
    onCopy: (e: ClipboardEvent<HTMLElement>) => {
      const td = cellOf(e.target);
      if (!td || window.getSelection()?.toString()) return;
      e.preventDefault();
      e.clipboardData.setData("text/plain", actions.text(...place(td)));
    },
    onPaste: (e: ClipboardEvent<HTMLElement>) => {
      const text = e.clipboardData.getData("text/plain");
      const cells = clipboardCells(text);
      const field = (e.target as HTMLElement).closest?.<HTMLElement>(".cell-input");
      // Dans un champ, un texte simple se colle comme d'habitude.
      const td = field ? cells && field.closest<HTMLElement>(CELL) : cellOf(e.target);
      if (!td || !text.trim()) return;
      e.preventDefault();
      const at = place(td);
      if (field) td.focus({ preventScroll: true });
      actions.paste(...at, cells ?? [[text.trim()]]);
    },
  };
}
