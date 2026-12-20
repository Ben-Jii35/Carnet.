import { t as tl } from "../../i18n";
// Annotations d'un PDF : surlignages (avec note facultative) rangés dans le bloc du document.
// Les rectangles sont en fractions de la page (0 à 1) : indépendants du zoom.

export type HighlightColor = "yellow" | "green" | "blue" | "pink";
export const COLORS: HighlightColor[] = ["yellow", "green", "blue", "pink"];
export const COLOR_LABEL: Record<HighlightColor, string> = { yellow: tl("Jaune"), green: tl("Vert"), blue: tl("Bleu"), pink: tl("Rose") };

export type Rect = [x: number, y: number, w: number, h: number];

export interface PdfAnnotation {
  id: string;
  /** Numéro de page, à partir de 1. */
  page: number;
  rects: Rect[];
  color: HighlightColor;
  /** Texte surligné. */
  text: string;
  note: string;
  createdAt: number;
}

const round = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Rectangles d'une sélection (coordonnées écran) ramenés à la page `box` en fractions,
 * fusionnés par ligne pour éviter un rectangle par mot.
 */
export function selectionRects(rects: { left: number; top: number; width: number; height: number }[], box: { left: number; top: number; width: number; height: number }): Rect[] {
  const inPage = rects
    .filter((r) => r.width > 0.5 && r.height > 0.5)
    .map((r) => ({ x: (r.left - box.left) / box.width, y: (r.top - box.top) / box.height, w: r.width / box.width, h: r.height / box.height }))
    .filter((r) => r.x + r.w > 0 && r.y + r.h > 0 && r.x < 1 && r.y < 1)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: { x: number; y: number; w: number; h: number }[] = [];
  for (const r of inPage) {
    const last = lines[lines.length - 1];
    const sameLine = last && Math.abs(last.y + last.h / 2 - (r.y + r.h / 2)) < Math.min(last.h, r.h) / 2;
    if (sameLine && r.x <= last.x + last.w + 0.02) {
      const x2 = Math.max(last.x + last.w, r.x + r.w);
      const y1 = Math.min(last.y, r.y);
      const y2 = Math.max(last.y + last.h, r.y + r.h);
      last.x = Math.min(last.x, r.x);
      last.w = x2 - last.x;
      last.y = y1;
      last.h = y2 - y1;
    } else lines.push({ ...r });
  }
  return lines.map((l) => {
    const x = Math.max(0, l.x);
    const y = Math.max(0, l.y);
    return [round(x), round(y), round(Math.min(1, l.x + l.w) - x), round(Math.min(1, l.y + l.h) - y)];
  });
}

/** Annotations rangées par page puis de haut en bas. */
export function sortAnnotations(list: PdfAnnotation[]): PdfAnnotation[] {
  return [...list].sort((a, b) => a.page - b.page || (a.rects[0]?.[1] ?? 0) - (b.rects[0]?.[1] ?? 0));
}

/** Les annotations d'un PDF en Markdown (citations et notes), pour les copier dans la page. */
export function annotationsMarkdown(name: string, list: PdfAnnotation[]): string {
  const lines = [`**Annotations — ${name}**`, ""];
  for (const a of sortAnnotations(list)) {
    lines.push(`> ${a.text.replace(/\s+/g, " ").trim() || "(zone)"} — p. ${a.page}`);
    if (a.note.trim()) lines.push("", a.note.trim());
    lines.push("");
  }
  return lines.join("\n").trim();
}

/** Lecture défensive de l'attribut du bloc (document ancien ou modifié à la main). */
export function parseAnnotations(v: unknown): PdfAnnotation[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((a): PdfAnnotation[] => {
    if (!a || typeof a !== "object") return [];
    const o = a as Record<string, unknown>;
    const rects = Array.isArray(o.rects) ? (o.rects.filter((r) => Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === "number")) as Rect[]) : [];
    if (typeof o.page !== "number" || !rects.length) return [];
    return [
      {
        id: typeof o.id === "string" ? o.id : crypto.randomUUID(),
        page: o.page,
        rects,
        color: COLORS.includes(o.color as HighlightColor) ? (o.color as HighlightColor) : "yellow",
        text: typeof o.text === "string" ? o.text : "",
        note: typeof o.note === "string" ? o.note : "",
        createdAt: typeof o.createdAt === "number" ? o.createdAt : 0,
      },
    ];
  });
}
