import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { cellValue, columnType, parseCsv } from "./csv";

/** Choisit un fichier CSV et en fait une base de données : 1re colonne = nom, types de colonnes devinés. */
export async function importCsv(parentId: string | null = null) {
  const app = useApp.getState();
  const path = await open({ title: "Importer un CSV", multiple: false, directory: false, filters: [{ name: "CSV", extensions: ["csv", "tsv", "txt"] }] });
  if (typeof path !== "string") return;
  try {
    const rows = parseCsv(await api.textFileRead(path));
    if (rows.length < 2) return app.toast("Ce fichier ne contient pas de lignes à importer", "error");
    const [head, ...body] = rows;
    const name = path.split(/[\\/]/).pop()!.replace(/\.(csv|tsv|txt)$/i, "") || "Import CSV";
    const db = await api.dbCreate(parentId, name);
    // La base arrive avec « Statut » et « Date » : on les retire, le fichier dicte les colonnes.
    for (const p of db.properties) await api.dbDeleteProperty(p.id);
    const cols = head.slice(1).map((h, i) => ({ name: h.trim() || `Colonne ${i + 2}`, type: columnType(body.map((r) => r[i + 1] ?? "")) }));
    const props = [];
    for (const c of cols) props.push(await api.dbAddProperty(db.page.id, c.name, c.type));
    for (const r of body) {
      const values: Record<string, unknown> = {};
      props.forEach((p, i) => {
        const v = cellValue(cols[i].type, r[i + 1] ?? "");
        if (v !== null) values[p.id] = v;
      });
      await api.dbAddRow(db.page.id, (r[0] ?? "").trim(), values);
    }
    await app.refreshPages();
    app.openPage(db.page.id);
    app.toast(`${body.length} ligne${body.length > 1 ? "s" : ""} importée${body.length > 1 ? "s" : ""}`);
  } catch (e) {
    app.fail(e);
  }
}
