// Chargement paresseux de pdf.js : rien n'est téléchargé tant qu'aucun PDF n'est affiché.
import type { PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { fileUrl } from "../../api";
import { t as tl } from "../../i18n";

type PdfJs = typeof import("pdfjs-dist");
let lib: Promise<PdfJs> | null = null;

export function pdfjs(): Promise<PdfJs> {
  lib ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = workerUrl;
    return m;
  });
  return lib;
}

/** Ouvre le PDF d'un fichier du coffre (servi par `carnet://`). */
export async function openPdf(fileId: string): Promise<PDFDocumentProxy> {
  const m = await pdfjs();
  const res = await fetch(fileUrl(fileId));
  if (!res.ok) throw new Error(tl("PDF introuvable dans le coffre"));
  const data = new Uint8Array(await res.arrayBuffer());
  return m.getDocument({
    data,
    cMapUrl: "/vendor/pdfjs/cmaps/",
    standardFontDataUrl: "/vendor/pdfjs/standard_fonts/",
    wasmUrl: "/vendor/pdfjs/wasm/",
  }).promise;
}

/** Texte de toutes les pages, une page par paragraphe, limité à `max` caractères. */
export async function pdfText(doc: PDFDocumentProxy, max = 200_000): Promise<string> {
  const out: string[] = [];
  let len = 0;
  for (let i = 1; i <= doc.numPages && len < max; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const t = tc.items
      .map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : ""))
      .join("")
      .replace(/[ \t]+/g, " ")
      .trim();
    if (t) {
      out.push(t);
      len += t.length;
    }
  }
  return out.join("\n\n").slice(0, max);
}
