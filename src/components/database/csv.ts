import type { PropertyType } from "../../api/types";

/** Séparateur le plus probable (« ; » en France, « , » ailleurs, tabulation depuis un tableur). */
export function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const count = (d: string) => {
    let n = 0;
    let quoted = false;
    for (const c of first) {
      if (c === '"') quoted = !quoted;
      else if (c === d && !quoted) n++;
    }
    return n;
  };
  const best = [";", ",", "\t"].map((d) => ({ d, n: count(d) })).sort((a, b) => b.n - a.n)[0];
  return best.n > 0 ? best.d : ",";
}

/** Lecture CSV (RFC 4180) : guillemets, guillemets doublés, retours à la ligne dans une cellule. Lignes vides ignorées. */
export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const NUM = /^-?\d{1,3}(?:[  ]?\d{3})*(?:[.,]\d+)?$|^-?\d+(?:[.,]\d+)?$/;
const BOOL = /^(oui|non|vrai|faux|true|false|yes|no|x|)$/i;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const FR = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

export const toNumber = (s: string) => Number(s.replace(/[  ]/g, "").replace(",", "."));

export function toDate(s: string): string | null {
  const v = s.trim();
  if (ISO.test(v)) return v;
  const m = FR.exec(v);
  if (!m) return null;
  const [d, mo] = [Number(m[1]), Number(m[2])];
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  return `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Type de propriété déduit des valeurs d'une colonne (au moins une valeur non vide). */
export function columnType(values: string[]): PropertyType {
  const vals = values.map((v) => v.trim()).filter(Boolean);
  if (!vals.length) return "text";
  // Des années (1979, 2021) s'affichent mieux en texte qu'en nombre (« 2 021 »).
  if (vals.every((v) => /^(1[5-9]|20)\d{2}$/.test(v))) return "text";
  if (vals.every((v) => NUM.test(v))) return "number";
  if (vals.every((v) => toDate(v))) return "date";
  if (vals.every((v) => BOOL.test(v)) && vals.some((v) => /^(oui|non|vrai|faux|true|false|yes|no)$/i.test(v))) return "checkbox";
  if (vals.every((v) => /^https?:\/\/\S+$/i.test(v))) return "url";
  return "text";
}

/** Valeur stockée pour une cellule, selon le type de la colonne. */
export function cellValue(type: PropertyType, raw: string): unknown {
  const v = raw.trim();
  if (!v) return null;
  if (type === "number") return toNumber(v);
  if (type === "date") return toDate(v);
  if (type === "checkbox") return /^(oui|vrai|true|yes|x)$/i.test(v);
  return v;
}
