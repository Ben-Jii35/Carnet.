import type { Database, Property, Row } from "../../api/types";
import { t } from "../../i18n";
import { displayTitle } from "../../stores/tree";
import { cellText, scalar } from "../database/logic";
import { esc, relationships, XML, type OfficePart } from "./parts";

export type XlsxCell = string | number | boolean | { date: string } | null;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

/** Jours depuis le 30/12/1899, comme Excel compte les dates (à partir de mars 1900). */
const serial = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000) + 25_569;

/** 0 → A, 25 → Z, 26 → AA. */
export function columnName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Nom de feuille accepté par Excel : 31 caractères au plus, sans `[ ] : * ? / \`. */
export const sheetName = (name: string) => [...name.replace(/[[\]:*?/\\]/g, " ").replace(/^'+|'+$/g, "").trim()].slice(0, 31).join("").trim() || t("Feuille 1");

function cell(v: XlsxCell, ref: string): string {
  if (v === null || v === "") return "";
  if (typeof v === "number") return Number.isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : "";
  if (typeof v === "boolean") return `<c r="${ref}" t="b"><v>${Number(v)}</v></c>`;
  if (typeof v === "object") return `<c r="${ref}" s="1"><v>${serial(v.date)}</v></c>`;
  // Texte écrit tel quel : « =1+1 » reste du texte, pas une formule.
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v.slice(0, 32_767))}</t></is></c>`;
}

const width = (v: XlsxCell) => (v === null ? 0 : typeof v === "object" ? 11 : Math.max(...String(v).split("\n").map((l) => l.length)));

/** Classeur d'une feuille : en-têtes en gras et figés, filtre automatique, vrais nombres et vraies dates. */
export function buildXlsx(name: string, head: string[], rows: XlsxCell[][]): OfficePart[] {
  const last = columnName(head.length - 1);
  const cols = head.map((h, i) => {
    const w = Math.min(60, Math.max(8, h.length + 4, ...rows.slice(0, 500).map((r) => width(r[i] ?? null) + 2)));
    return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
  });
  const line = (cells: string, n: number) => `<row r="${n}">${cells}</row>`;
  const top = line(head.map((h, i) => `<c r="${columnName(i)}1" s="2" t="inlineStr"><is><t xml:space="preserve">${esc(h)}</t></is></c>`).join(""), 1);
  const body = rows.map((r, y) => line(r.map((v, x) => cell(v, `${columnName(x)}${y + 2}`)).join(""), y + 2));
  const area = `A1:${last}${rows.length + 1}`;
  const title = sheetName(name);
  return [
    {
      path: "[Content_Types].xml",
      text: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    { path: "_rels/.rels", text: relationships([{ id: "rId1", type: `${REL}/officeDocument`, target: "xl/workbook.xml" }]) },
    {
      path: "xl/workbook.xml",
      text: `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${esc(title)}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${esc(title.replace(/'/g, "''"))}'!$A$1:$${last}$${rows.length + 1}</definedName></definedNames></workbook>`,
    },
    {
      path: "xl/_rels/workbook.xml.rels",
      text: relationships([
        { id: "rId1", type: `${REL}/worksheet`, target: "worksheets/sheet1.xml" },
        { id: "rId2", type: `${REL}/styles`, target: "styles.xml" },
      ]),
    },
    {
      path: "xl/styles.xml",
      text: `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    },
    {
      path: "xl/worksheets/sheet1.xml",
      text: `${XML}<worksheet xmlns="${MAIN}"><dimension ref="${area}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols.join("")}</cols><sheetData>${top}${body.join("")}</sheetData><autoFilter ref="${area}"/></worksheet>`,
    },
  ];
}

/** Lignes et colonnes d'une vue, chacune avec son vrai type. */
export function databaseXlsx(db: Database, rows: Row[], props: Property[], titles?: Map<string, string>): OfficePart[] {
  const value = (row: Row, p: Property): XlsxCell => {
    const v = scalar(db, row, p, titles);
    if (typeof v === "number" || typeof v === "boolean" || v === null) return v;
    if (DAY.test(v) && ["date", "formula", "rollup", "created", "modified"].includes(p.type) && v >= "1900-03-01") return { date: v };
    return cellText(db, row, p, titles);
  };
  return buildXlsx(displayTitle(db.page), [t("Nom"), ...props.map((p) => p.name)], rows.map((r) => [displayTitle(r.page), ...props.map((p) => value(r, p))]));
}
