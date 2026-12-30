/** Un fichier Word ou Excel est une archive de petits fichiers XML : le cœur Rust la referme (`zip_write`). */
export interface OfficePart {
  path: string;
  text?: string;
  base64?: string;
}

export const XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;

/** Texte sûr dans du XML : les caractères de contrôle qu'Office refuse sont retirés. */
export const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const relationships = (list: { id: string; type: string; target: string; external?: boolean }[]) =>
  `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${esc(r.target)}"${r.external ? ' TargetMode="External"' : ""}/>`)
    .join("")}</Relationships>`;
