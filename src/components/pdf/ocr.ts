// Reconnaissance de texte (OCR) hors ligne : Tesseract (WebAssembly), français et anglais,
// avec les fichiers fournis par l'application (aucun envoi sur internet).
import type { Worker } from "tesseract.js";
import { t } from "../../i18n";

let worker: Promise<Worker> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

function getWorker(): Promise<Worker> {
  worker ??= Promise.all([import("tesseract.js"), import("wasm-feature-detect")]).then(async ([{ createWorker }, { simd }]) => {
    // Tous les moteurs web visés (WebView2, WebKit récent) gèrent SIMD : on n'embarque que cette version.
    if (!(await simd())) throw new Error(t("La reconnaissance de texte n'est pas disponible sur ce système."));
    return createWorker(["fra", "eng"], 1, {
      workerPath: "/vendor/ocr/worker.min.js",
      corePath: "/vendor/ocr/tesseract-core-simd-lstm.wasm.js",
      langPath: "/vendor/ocr/lang",
      gzip: true,
      workerBlobURL: false,
      cacheMethod: "none",
    });
  });
  worker.catch(() => (worker = null));
  return worker;
}

/** Libère la mémoire (~100 Mo) une minute après la dernière reconnaissance. */
function scheduleRelease() {
  clearTimeout(idle);
  idle = setTimeout(() => {
    const w = worker;
    worker = null;
    void w?.then((x) => x.terminate()).catch(() => {});
  }, 60_000);
}

/** Texte reconnu dans une image (Blob, canvas ou URL), lignes gardées, espaces nettoyés. */
export async function recognize(image: Blob | HTMLCanvasElement | string): Promise<string> {
  clearTimeout(idle);
  try {
    const w = await getWorker();
    const { data } = await w.recognize(image);
    return cleanOcr(data.text);
  } finally {
    scheduleRelease();
  }
}

/** Nettoie la sortie de Tesseract : espaces multiples, lignes vides en trop, césures en fin de ligne. */
export function cleanOcr(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
