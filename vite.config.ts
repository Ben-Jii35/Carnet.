import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { join, normalize } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const host = process.env.TAURI_DEV_HOST;

// Polices d'Excalidraw servies localement (l'application fonctionne hors ligne,
// sans aller chercher les polices sur un CDN).
const EXCALIDRAW_FONTS = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
function excalidrawFonts(): Plugin {
  let outDir = "dist";
  return {
    name: "carnet-excalidraw-fonts",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use("/excalidraw/fonts", (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? "").split("?")[0])).replace(/^([/\\])+/, "");
        const file = join(EXCALIDRAW_FONTS, rel);
        if (rel.includes("..") || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader("Content-Type", file.endsWith(".woff2") ? "font/woff2" : "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      cpSync(EXCALIDRAW_FONTS, join(outDir, "excalidraw/fonts"), { recursive: true });
    },
  };
}

// https://v2.tauri.app/start/frontend/vite/
export default defineConfig({
  plugins: [react(), excalidrawFonts()],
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
    chunkSizeWarningLimit: 4000,
  },
});
