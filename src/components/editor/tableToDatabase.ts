// Tableau d'une page → base de données : les lignes deviennent des fiches, les colonnes des propriétés.
import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { t } from "../../i18n";
import { databaseFromRows } from "../database/importCsv";

const textOf = (cell: PMNode) => cell.textBetween(0, cell.content.size, "\n", (n) => String(n.attrs.label ?? "")).trim();

/** Lignes du tableau, la première donnant les noms des colonnes. Une cellule fusionnée remplit toutes ses cases. */
export function tableRows(table: PMNode): string[][] {
  const grid: string[][] = Array.from({ length: table.childCount }, () => []);
  let heads = table.childCount > 0;
  table.forEach((row, _, y) => {
    let x = 0;
    row.forEach((cell) => {
      if (y === 0 && cell.type.name !== "tableHeader") heads = false;
      while (grid[y][x] !== undefined) x++;
      const { colspan = 1, rowspan = 1 } = cell.attrs as { colspan?: number; rowspan?: number };
      for (let dy = 0; dy < rowspan && y + dy < grid.length; dy++) for (let dx = 0; dx < colspan; dx++) grid[y + dy][x + dx] = textOf(cell);
      x += colspan;
    });
  });
  const width = Math.max(0, ...grid.map((r) => r.length));
  const rows = grid.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  // Sans ligne d'en-tête, la première ligne est une fiche comme les autres.
  const names = heads ? rows.shift()! : [];
  const filled = rows.filter((r) => r.some(Boolean));
  return [Array.from({ length: width }, (_, i) => names[i] || (i ? t("Colonne {0}", i + 1) : t("Nom"))), ...filled];
}

/** Crée la base sous la page, puis met son bloc à la place du tableau. Ctrl Z rend le tableau. */
export async function tableToDatabase(editor: Editor, pageId: string, table: PMNode) {
  const { pages, refreshPages, toast, fail } = useApp.getState();
  try {
    const rows = tableRows(table);
    if (rows.length < 2) return toast(t("Ce tableau n'a pas encore de lignes à convertir"));
    const page = pages.find((p) => p.id === pageId);
    const { page: db } = await databaseFromRows(pageId, t("Tableau de « {0} »", displayTitle(page)), rows);
    await refreshPages();
    // La page a pu changer pendant la création : on retrouve le tableau là où il est maintenant.
    let at = -1;
    if (!editor.isDestroyed) editor.state.doc.descendants((n, pos) => (n === table ? ((at = pos), false) : at < 0));
    if (at < 0) return toast(t("Base « {0} » créée dans cette page", displayTitle(db)), "info", { label: t("Ouvrir"), run: () => useApp.getState().openPage(db.id) });
    const block = editor.schema.nodes.databaseBlock.create({ pageId: db.id, viewId: null, label: db.title });
    editor.view.dispatch(editor.state.tr.replaceWith(at, at + table.nodeSize, block));
    toast(t("Tableau transformé en base de données"), "info", { label: t("Annuler"), run: () => editor.isDestroyed || editor.chain().focus().undo().run() });
  } catch (e) {
    fail(e);
  }
}
