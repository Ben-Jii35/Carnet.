/// <reference types="vitest/config" />
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const host = process.env.TAURI_DEV_HOST;

// Fichiers servis tels quels depuis node_modules : l'application fonctionne hors ligne, sans CDN.
// Polices d'Excalidraw, ressources de pdf.js (polices, cmaps, wasm) et de la reconnaissance de texte (OCR).
const VENDOR: { url: string; dir: string; only?: RegExp }[] = [
  { url: "/excalidraw/fonts", dir: "node_modules/@excalidraw/excalidraw/dist/prod/fonts" },
  { url: "/vendor/pdfjs/cmaps", dir: "node_modules/pdfjs-dist/cmaps" },
  { url: "/vendor/pdfjs/standard_fonts", dir: "node_modules/pdfjs-dist/standard_fonts" },
  { url: "/vendor/pdfjs/wasm", dir: "node_modules/pdfjs-dist/wasm" },
  { url: "/vendor/ocr", dir: "node_modules/tesseract.js/dist", only: /^worker\.min\.js$/ },
  { url: "/vendor/ocr", dir: "node_modules/tesseract.js-core", only: /^tesseract-core-simd-lstm\.wasm\.js$/ },
  { url: "/vendor/ocr/lang", dir: "node_modules/@tesseract.js-data/fra/4.0.0_best_int" },
  { url: "/vendor/ocr/lang", dir: "node_modules/@tesseract.js-data/eng/4.0.0_best_int" },
];
const MIME: Record<string, string> = { ".woff2": "font/woff2", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm" };
function vendorFiles(): Plugin {
  let outDir = "dist";
  return {
    name: "carnet-vendor-files",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    configureServer(server) {
      for (const v of VENDOR) {
        server.middlewares.use(v.url, (req, res, next) => {
          const rel = normalize(decodeURIComponent((req.url ?? "").split("?")[0])).replace(/^([/\\])+/, "");
          const file = join(v.dir, rel);
          if (rel.includes("..") || (v.only && !v.only.test(rel)) || !existsSync(file) || !statSync(file).isFile()) return next();
          res.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
          createReadStream(file).pipe(res);
        });
      }
    },
    closeBundle() {
      for (const v of VENDOR) {
        const dest = join(outDir, v.url);
        mkdirSync(dest, { recursive: true });
        for (const name of readdirSync(v.dir)) {
          if (v.only && !v.only.test(name)) continue;
          cpSync(join(v.dir, name), join(dest, name), { recursive: true });
        }
      }
    },
  };
}

// https://v2.tauri.app/start/frontend/vite/
export default defineConfig({
  plugins: [react(), vendorFiles()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: "es2022",
    // Deux fenêtres : Carnet, et la petite fenêtre de capture.
    rollupOptions: { input: { main: "index.html", capture: "capture.html" } },
    chunkSizeWarningLimit: 4000,
  },
  // Les tests vérifient les textes français, quelle que soit la langue de la machine.
  test: { include: ["src/**/*.test.{ts,tsx}"], setupFiles: ["src/test-setup.ts"] },
});
