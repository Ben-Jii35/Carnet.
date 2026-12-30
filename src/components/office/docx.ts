import { lang, t } from "../../i18n";
import { esc, relationships, XML, type OfficePart } from "./parts";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const EMU = 9525; // par pixel
/** Largeur du texte d'une page A4 à marges de 2,5 cm, en vingtièmes de point. */
const PAGE_WIDTH = 9070;
const MAX_IMAGE = { width: 604, height: 860 };

/** Mise en forme d'un morceau de texte. */
interface Style {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  color?: string;
  back?: string;
  position?: "superscript" | "subscript";
}

/** Où se trouve le paragraphe : liste, retrait, encadré, largeur disponible. */
interface Place {
  list?: { id: number; level: number };
  indent: number;
  style?: string;
  box?: string;
  width: number;
  bold?: boolean;
}

const CALLOUT: Record<string, string> = { note: "EAF1FB", conseil: "E8F5EC", attention: "FDF3DD", danger: "FCE8E6" };
const BLOCK = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "TABLE", "HR", "DIV", "DETAILS", "SUMMARY", "FIGURE", "SECTION", "NAV", "IFRAME"]);

/** `#rgb`, `#rrggbb` ou `rgb(…)` → `RRGGBB`. Les couleurs du thème (`var(…)`) sont laissées à Word. */
export function hex(color: string | null | undefined): string | undefined {
  const c = (color ?? "").trim();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c);
  if (short) return short.slice(1).map((x) => x + x).join("").toUpperCase();
  if (/^#[0-9a-f]{6}/i.test(c)) return c.slice(1, 7).toUpperCase();
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
  return rgb ? rgb.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("").toUpperCase() : undefined;
}

/** Dimensions d'une image PNG, GIF ou JPEG, lues dans son en-tête. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length > 24 && v.getUint32(0) === 0x89504e47) return { width: v.getUint32(16), height: v.getUint32(20) };
  if (bytes.length > 10 && v.getUint32(0) === 0x47494638) return { width: v.getUint16(6, true), height: v.getUint16(8, true) };
  if (bytes.length > 4 && v.getUint16(0) === 0xffd8)
    for (let i = 2; i + 9 < bytes.length && bytes[i] === 0xff; i += 2 + v.getUint16(i + 2)) {
      const m = bytes[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: v.getUint16(i + 7), height: v.getUint16(i + 5) };
    }
  return null;
}

/** Page (HTML de l'export, images incluses en `data:`) → document Word. */
export function buildDocx(title: string, html: string): OfficePart[] {
  const root = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html").body.firstElementChild!;
  const rels = [
    { id: "rId1", type: `${REL}/styles`, target: "styles.xml", external: false },
    { id: "rId2", type: `${REL}/numbering`, target: "numbering.xml", external: false },
  ];
  const media: OfficePart[] = [];
  /** Listes numérotées : chacune repart de son propre début. */
  const numbered: number[] = [];
  let shapes = 0;

  const relate = (type: string, target: string, external = false) => {
    const id = `rId${rels.length + 1}`;
    rels.push({ id, type: `${REL}/${type}`, target, external });
    return id;
  };

  const run = (inner: string, s: Style) => {
    const p = [
      s.code && `<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>`,
      s.bold && "<w:b/>",
      s.italic && "<w:i/>",
      s.strike && "<w:strike/>",
      s.color && `<w:color w:val="${s.color}"/>`,
      s.code && `<w:sz w:val="20"/>`,
      s.underline && `<w:u w:val="single"/>`,
      (s.back || s.code) && `<w:shd w:val="clear" w:color="auto" w:fill="${s.back ?? "F1EFEA"}"/>`,
      s.position && `<w:vertAlign w:val="${s.position}"/>`,
    ].filter(Boolean);
    return `<w:r>${p.length ? `<w:rPr>${p.join("")}</w:rPr>` : ""}${inner}</w:r>`;
  };
  const words = (s: string, style: Style) =>
    s
      .split("\n")
      .map((l, i) => (i ? run("<w:br/>", style) : "") + (l ? run(`<w:t xml:space="preserve">${esc(l)}</w:t>`, style) : ""))
      .join("");

  const picture = (img: Element, room: number): string => {
    const m = /^data:image\/(png|jpe?g|gif);base64,(.+)$/i.exec(img.getAttribute("src") ?? "");
    const alt = img.getAttribute("alt") ?? "";
    if (!m) {
      const src = img.getAttribute("src") ?? "";
      return /^https?:/i.test(src) ? link(src, words(alt || src, { color: "0563C1", underline: true })) : alt ? words(`🖼 ${alt}`, {}) : "";
    }
    const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    const size = imageSize(bytes) ?? { width: 400, height: 300 };
    const asked = Number.parseFloat(img.getAttribute("width") ?? (img as HTMLElement).style.width);
    // Largeur choisie dans la page, en pixels ou en part de la page.
    const wanted = !Number.isFinite(asked) ? size.width : /%/.test(img.getAttribute("width") ?? (img as HTMLElement).style.width) ? (MAX_IMAGE.width * asked) / 100 : asked;
    const k = Math.min(1, wanted / size.width || 1, (room / 15) / size.width, MAX_IMAGE.height / size.height);
    const [cx, cy] = [size.width, size.height].map((n) => Math.max(1, Math.round(n * k * EMU)));
    const ext = m[1].toLowerCase() === "jpg" ? "jpeg" : m[1].toLowerCase();
    const n = ++shapes;
    media.push({ path: `word/media/image${n}.${ext}`, base64: m[2] });
    const id = relate("image", `media/image${n}.${ext}`);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Image ${n}" descr="${esc(alt)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}.${ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const link = (href: string, runs: string) => (runs ? `<w:hyperlink r:id="${relate("hyperlink", href, true)}">${runs}</w:hyperlink>` : "");

  /** Texte et images d'un paragraphe. */
  const inline = (nodes: Iterable<Node>, s: Style, room: number, pre = false): string => {
    let out = "";
    for (const n of nodes) {
      if (n.nodeType === 3) {
        out += words(pre ? (n.textContent ?? "") : (n.textContent ?? "").replace(/\s+/g, " "), s);
        continue;
      }
      if (!(n instanceof Element)) continue;
      const css = (n as HTMLElement).style;
      const kids = (x: Style) => inline(n.childNodes, { ...s, ...x }, room, pre);
      const type = n.getAttribute("data-type");
      if (type === "inline-math" || type === "block-math") out += words(n.getAttribute("data-latex") ?? n.textContent ?? "", { ...s, code: true });
      else if (n.tagName === "BR") out += run("<w:br/>", {});
      else if (n.tagName === "IMG") out += picture(n, room);
      else if (n.tagName === "STRONG" || n.tagName === "B") out += kids({ bold: true });
      else if (n.tagName === "EM" || n.tagName === "I") out += kids({ italic: true });
      else if (n.tagName === "U") out += kids({ underline: true });
      else if (n.tagName === "S" || n.tagName === "DEL") out += kids({ strike: true });
      else if (n.tagName === "CODE") out += pre ? kids({}) : kids({ code: true });
      else if (n.tagName === "SUP" || n.tagName === "SUB") out += kids({ position: n.tagName === "SUP" ? "superscript" : "subscript" });
      else if (n.tagName === "MARK") out += kids({ back: hex(css.backgroundColor) ?? hex(n.getAttribute("data-color")) ?? "FFF2A8" });
      else if (n.tagName === "A") {
        const href = n.getAttribute("href") ?? "";
        out += /^(https?|mailto|tel):/i.test(href) ? link(href, kids({ color: "0563C1", underline: true })) : kids({});
      } else out += kids({ ...(hex(css.color) && { color: hex(css.color) }), ...(hex(css.backgroundColor) && { back: hex(css.backgroundColor) }) });
    }
    return out;
  };

  const paragraph = (runs: string, p: Place, more = "") => {
    const props = [
      p.style && `<w:pStyle w:val="${p.style}"/>`,
      p.list && `<w:numPr><w:ilvl w:val="${Math.min(8, p.list.level)}"/><w:numId w:val="${p.list.id}"/></w:numPr>`,
      p.box && `<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="${p.box === "F1EFEA" ? "D8D4CA" : "9AA7B8"}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${p.box}"/>`,
      !p.list && p.indent > 0 && `<w:ind w:left="${p.indent}"/>`,
      more,
    ].filter(Boolean);
    return `<w:p>${props.length ? `<w:pPr>${props.join("")}</w:pPr>` : ""}${runs}</w:p>`;
  };

  const table = (el: Element, p: Place): string => {
    const lines = [...el.querySelectorAll("tr")].filter((tr) => tr.closest("table") === el);
    const span = (c: Element, name: string) => Math.max(1, Number.parseInt(c.getAttribute(name) ?? "1", 10) || 1);
    const count = Math.max(1, ...lines.map((tr) => [...tr.children].reduce((n, c) => n + span(c, "colspan"), 0)));
    const width = p.width - p.indent;
    const each = Math.floor(width / count);
    /** Cellules fusionnées vers le bas : colonne → lignes restantes. */
    const down = new Map<number, { left: number; cols: number }>();
    const body = lines.map((tr) => {
      const cells = [...tr.children];
      let out = "";
      let x = 0;
      const covered = () => {
        for (let d = down.get(x); d && d.left > 0; d = down.get(x)) {
          d.left--;
          out += `<w:tc><w:tcPr><w:tcW w:w="${each * d.cols}" w:type="dxa"/>${d.cols > 1 ? `<w:gridSpan w:val="${d.cols}"/>` : ""}<w:vMerge/></w:tcPr><w:p/></w:tc>`;
          x += d.cols;
        }
      };
      for (const c of cells) {
        covered();
        const [cols, rows] = [span(c, "colspan"), span(c, "rowspan")];
        const head = c.tagName === "TH";
        const back = hex((c as HTMLElement).style.backgroundColor) ?? hex(c.getAttribute("data-background-color")) ?? (head ? "F3F1EC" : undefined);
        if (rows > 1) down.set(x, { left: rows - 1, cols });
        out += `<w:tc><w:tcPr><w:tcW w:w="${each * cols}" w:type="dxa"/>${cols > 1 ? `<w:gridSpan w:val="${cols}"/>` : ""}${rows > 1 ? `<w:vMerge w:val="restart"/>` : ""}${back ? `<w:shd w:val="clear" w:color="auto" w:fill="${back}"/>` : ""}</w:tcPr>${filled(blocks(c.childNodes, { indent: 0, width: each * cols - 220, style: "Cell", bold: head }))}</w:tc>`;
        x += cols;
      }
      covered();
      return `<w:tr>${lines.indexOf(tr) === 0 && cells.every((c) => c.tagName === "TH") ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${out || "<w:tc><w:p/></w:tc>"}</w:tr>`;
    });
    return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${each * count}" w:type="dxa"/>${p.indent ? `<w:tblInd w:w="${p.indent}" w:type="dxa"/>` : ""}</w:tblPr><w:tblGrid>${`<w:gridCol w:w="${each}"/>`.repeat(count)}</w:tblGrid>${body.join("")}</w:tbl><w:p><w:pPr><w:pStyle w:val="After"/></w:pPr></w:p>`;
  };

  /** Une cellule finit toujours par un paragraphe. */
  const filled = (xml: string) => (xml.endsWith("</w:p>") || xml.endsWith("<w:p/>") ? xml : `${xml}<w:p/>`);

  const columns = (el: Element, p: Place): string => {
    const cols = [...el.children];
    if (!cols.length) return "";
    const each = Math.floor((p.width - p.indent) / cols.length);
    return `<w:tbl><w:tblPr><w:tblW w:w="${each * cols.length}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${each}"/>`.repeat(cols.length)}</w:tblGrid><w:tr>${cols
      .map((c) => `<w:tc><w:tcPr><w:tcW w:w="${each}" w:type="dxa"/></w:tcPr>${filled(blocks(c.childNodes, { indent: 0, width: each - 220 }))}</w:tc>`)
      .join("")}</w:tr></w:tbl><w:p><w:pPr><w:pStyle w:val="After"/></w:pPr></w:p>`;
  };

  const list = (el: Element, p: Place): string => {
    const level = p.list ? p.list.level + 1 : 0;
    const tasks = el.getAttribute("data-type") === "taskList";
    let id = 1;
    if (el.tagName === "OL") id = numbered.push(Number.parseInt(el.getAttribute("start") ?? "1", 10) || 1) + 1;
    return [...el.children]
      .map((li) => {
        const done = li.getAttribute("data-checked") === "true";
        // La case, puis le texte rangé à côté par l'éditeur.
        const content = tasks ? (li.querySelector(":scope > div") ?? li) : li;
        const indent = p.indent + (p.list && !tasks ? 0 : 360);
        const first = [...content.childNodes];
        let lead = "";
        const at = first.findIndex((n) => n instanceof Element && BLOCK.has(n.tagName));
        const head = at < 0 ? first : first.slice(0, at);
        const box = tasks ? words(done ? "☑ " : "☐ ", {}) : "";
        const style: Style = tasks && done ? { strike: true, color: "808080" } : {};
        const own: Place = tasks ? { ...p, list: undefined, indent, style: "Item" } : { ...p, list: { id, level }, style: "Item" };
        let rest = at < 0 ? [] : first.slice(at);
        if (head.some((n) => n.textContent?.trim() || n instanceof Element)) lead = paragraph(box + inline(head, style, p.width - indent), own);
        else if (rest[0] instanceof Element && rest[0].tagName === "P") {
          lead = paragraph(box + inline(rest[0].childNodes, style, p.width - indent), own);
          rest = rest.slice(1);
        } else lead = paragraph(box, own);
        // Sous-listes un cran plus loin ; autres blocs alignés sur le texte.
        const under = 360 * (level + 1) + p.indent;
        return (
          lead +
          rest
            .filter((n): n is Element => n instanceof Element)
            .map((n) => (n.tagName === "UL" || n.tagName === "OL" ? list(n, tasks ? { ...p, list: undefined, indent } : { ...p, list: { id, level } }) : blocks([n], { ...p, list: undefined, indent: tasks ? indent : under })))
            .join("")
        );
      })
      .join("");
  };

  const blocks = (nodes: Iterable<Node>, p: Place): string => {
    let out = "";
    /** Texte posé hors de tout paragraphe. */
    let loose: Node[] = [];
    const flushLoose = () => {
      if (loose.some((n) => n.textContent?.trim() || (n instanceof Element && n.tagName === "IMG"))) out += paragraph(inline(loose, { bold: p.bold }, p.width - p.indent), p);
      loose = [];
    };
    for (const n of nodes) {
      if (!(n instanceof Element) || !BLOCK.has(n.tagName)) {
        loose.push(n);
        continue;
      }
      flushLoose();
      const align = { center: "center", right: "right", justify: "both" }[(n as HTMLElement).style.textAlign];
      const more = align ? `<w:jc w:val="${align}"/>` : "";
      const type = n.getAttribute("data-type");
      const h = /^H([1-6])$/.exec(n.tagName);
      if (type === "toc" || n.tagName === "NAV") continue;
      if (h) out += paragraph(inline(n.childNodes, {}, p.width), { ...p, style: `Heading${Math.min(4, Number(h[1]))}` }, more);
      else if (n.tagName === "P" || n.tagName === "SUMMARY") out += paragraph(inline(n.childNodes, { bold: p.bold || n.tagName === "SUMMARY" }, p.width - p.indent), p, more);
      else if (n.tagName === "UL" || n.tagName === "OL") out += list(n, { ...p, style: undefined });
      else if (n.tagName === "BLOCKQUOTE") out += blocks(n.childNodes, { ...p, style: "Quote", indent: p.indent + 360 });
      else if (n.tagName === "PRE") out += paragraph(inline(n.childNodes, {}, p.width, true), { ...p, style: "Code", box: "F1EFEA" });
      else if (n.tagName === "HR") out += `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="C8C4BA"/></w:pBdr></w:pPr></w:p>`;
      else if (n.tagName === "TABLE") out += table(n, p);
      else if (n.tagName === "IFRAME") continue;
      else if (type === "columns") out += columns(n, p);
      else if (type === "callout") out += blocks(n.childNodes, { ...p, indent: p.indent + 200, box: CALLOUT[n.getAttribute("data-variant") ?? "note"] ?? CALLOUT.note });
      else if (type === "file") out += paragraph(words(`📎 ${n.getAttribute("name") ?? ""}`, {}), p);
      else if (type === "embed") {
        const url = n.getAttribute("data-url") || n.getAttribute("data-src") || "";
        if (/^https?:/i.test(url)) out += paragraph(link(url, words(url, { color: "0563C1", underline: true })), p);
      } else if (type === "block-math") out += paragraph(inline([n], {}, p.width), p, `<w:jc w:val="center"/>`);
      else out += blocks(n.childNodes, p);
    }
    flushLoose();
    return out;
  };

  const body = paragraph(words(title, {}), { indent: 0, style: "Title", width: PAGE_WIDTH }) + blocks(root.childNodes, { indent: 0, width: PAGE_WIDTH });
  const NS = `xmlns:w="${W}" xmlns:r="${REL}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`;
  const kinds = [...new Set(media.map((m) => m.path.split(".").pop()!))];
  return [
    {
      path: "[Content_Types].xml",
      text: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${kinds.map((k) => `<Default Extension="${k}" ContentType="image/${k}"/>`).join("")}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`,
    },
    { path: "_rels/.rels", text: relationships([{ id: "rId1", type: `${REL}/officeDocument`, target: "word/document.xml" }]) },
    {
      path: "word/document.xml",
      text: `${XML}<w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    },
    { path: "word/_rels/document.xml.rels", text: relationships(rels) },
    { path: "word/styles.xml", text: styles() },
    { path: "word/numbering.xml", text: numbering(numbered) },
    ...media,
  ];
}

function styles(): string {
  const style = (id: string, name: string, p: string, r = "", more = "") =>
    `<w:style w:type="paragraph" w:styleId="${id}"${more}><w:name w:val="${name}"/>${id === "Normal" ? "" : `<w:basedOn w:val="Normal"/>`}${/^(Heading|Title)/.test(id) ? `<w:next w:val="Normal"/>` : ""}<w:qFormat/><w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`;
  const heading = (n: number, size: number, before: number) => style(`Heading${n}`, `heading ${n}`, `<w:keepNext/><w:spacing w:before="${before}" w:after="80" w:line="259" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/>`, `<w:b/><w:sz w:val="${size}"/>`);
  return `${XML}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${lang() === "en" ? "en-US" : "fr-FR"}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${[
    style("Normal", "Normal", "", "", ` w:default="1"`),
    style("Title", "Title", `<w:spacing w:after="240" w:line="240" w:lineRule="auto"/>`, `<w:b/><w:sz w:val="48"/>`),
    heading(1, 34, 360),
    heading(2, 28, 280),
    heading(3, 24, 220),
    heading(4, 22, 180),
    style("Quote", "Quote", "", `<w:i/><w:color w:val="5F5C55"/>`),
    style("Item", "List Paragraph", `<w:spacing w:after="40"/>`),
    style("Code", "Code", `<w:spacing w:after="160" w:line="252" w:lineRule="auto"/>`, `<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/>`),
    style("Cell", "Cell", `<w:spacing w:before="40" w:after="40" w:line="252" w:lineRule="auto"/>`),
    style("After", "After table", `<w:spacing w:after="0" w:line="160" w:lineRule="exact"/>`),
  ].join("")}<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="C8C4BA"/>`).join("")}</w:tblBorders></w:tblPr></w:style></w:styles>`;
}

/** Liste à puces (1), puis une numérotation par liste numérotée. */
function numbering(starts: number[]): string {
  const levels = (format: (i: number) => string) => Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/>${format(i)}<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join("");
  const bullet = levels((i) => `<w:numFmt w:val="bullet"/><w:lvlText w:val="${["•", "◦", "▪"][i % 3]}"/>`);
  const decimal = levels((i) => `<w:numFmt w:val="${["decimal", "lowerLetter", "lowerRoman"][i % 3]}"/><w:lvlText w:val="%${i + 1}."/>`);
  const nums = starts.map((s, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/>${Array.from({ length: 9 }, (_, l) => `<w:lvlOverride w:ilvl="${l}"><w:startOverride w:val="${s}"/></w:lvlOverride>`).join("")}</w:num>`);
  return `${XML}<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${bullet}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${decimal}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${nums.join("")}</w:numbering>`;
}

/** Word ne lit ni SVG ni WebP partout : ces images passent en PNG, à leur double taille pour rester nettes. */
export async function wordImages(html: string): Promise<string> {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild as HTMLElement;
  for (const img of root.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? "";
    if (!src.startsWith("data:") || /^data:image\/(png|jpe?g|gif);base64,/i.test(src)) continue;
    try {
      const pic = new Image();
      pic.src = src;
      await pic.decode();
      const [w, h] = [pic.naturalWidth || 600, pic.naturalHeight || 400];
      const k = Math.min(2, 3000 / Math.max(w, h));
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(w * k), height: Math.round(h * k) });
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(pic, 0, 0, canvas.width, canvas.height);
      img.setAttribute("src", canvas.toDataURL("image/png"));
      if (!img.getAttribute("width") && !img.style.width) img.setAttribute("width", String(w));
    } catch {
      img.setAttribute("alt", img.getAttribute("alt") || t("Image"));
    }
  }
  return root.innerHTML;
}
