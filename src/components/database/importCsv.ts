import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../api";
import type { PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { cellValue, columnType, parseCsv } from "./csv";
import { t } from "../../i18n";

/** Base créée depuis un tableau : la page de la base, ses lignes par nom, ses colonnes. */
export interface CsvDatabase {
  page: PageMeta;
  rows: Map<string, string>;
  columns: string[];
}

/** Crée une base depuis un tableau (1re ligne = en-têtes, 1re colonne = nom), types de colonnes devinés. */
export async function databaseFromRows(parentId: string | null, name: string, rows: string[][]): Promise<CsvDatabase> {
  const [head, ...body] = rows;
  const db = await api.dbCreate(parentId, name);
  // La base arrive avec « Statut » et « Date » : on les retire, le fichier dicte les colonnes.
  for (const p of db.properties) await api.dbDeleteProperty(p.id);
  const cols = head.slice(1).map((h, i) => ({ name: h.trim() || t("Colonne {0}", i + 2), type: columnType(body.map((r) => r[i + 1] ?? "")) }));
  const props = [];
  for (const c of cols) props.push(await api.dbAddProperty(db.page.id, c.name, c.type));
  const created = new Map<string, string>();
  for (const r of body) {
    const values: Record<string, unknown> = {};
    props.forEach((p, i) => {
      const v = cellValue(cols[i].type, r[i + 1] ?? "");
      if (v !== null) values[p.id] = v;
    });
    const title = (r[0] ?? "").trim();
    const row = await api.dbAddRow(db.page.id, title, values);
    if (title && !created.has(title.toLowerCase())) created.set(title.toLowerCase(), row.page.id);
  }
  return { page: db.page, rows: created, columns: [head[0] ?? "", ...cols.map((c) => c.name)] };
}

/** Choisit un fichier CSV et en fait une base de données. */
export async function importCsv(parentId: string | null = null) {
  const app = useApp.getState();
  const path = await open({ title: t("Importer un CSV"), multiple: false, directory: false, filters: [{ name: "CSV", extensions: ["csv", "tsv", "txt"] }] });
  if (typeof path !== "string") return;
  try {
    const rows = parseCsv(await api.textFileRead(path));
    if (rows.length < 2) return app.toast(t("Ce fichier ne contient pas de lignes à importer"), "error");
    const name = path.split(/[\\/]/).pop()!.replace(/\.(csv|tsv|txt)$/i, "") || t("Import CSV");
    const db = await databaseFromRows(parentId, name, rows);
    await app.refreshPages();
    app.openPage(db.page.id);
    const n = rows.length - 1;
    app.toast(t("{0} ligne{1} importée{2}", n, n > 1 ? "s" : "", n > 1 ? "s" : ""));
  } catch (e) {
    app.fail(e);
  }
}
