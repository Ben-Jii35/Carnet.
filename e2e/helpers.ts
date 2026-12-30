import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

const FAKE = readFileSync(join(import.meta.dirname, "fake-tauri.js"), "utf8");
/** Script ajouté par `code.rs` à chaque page HTML d'un aperçu : erreurs signalées, `localStorage` en mémoire. */
const PRELUDE = /PRELUDE: &str = r#"(.*?)"#;/s.exec(readFileSync(join(import.meta.dirname, "../src-tauri/src/code.rs"), "utf8"))![1];
const NEWS_ID = /NEWS_ID = "([^"]+)"/.exec(readFileSync(join(import.meta.dirname, "../src/components/common/WhatsNew.tsx"), "utf8"))![1];

/** Ouvre Carnet avec le faux cœur ; `seed.pages` crée un coffre de N pages. */
export async function openApp(page: Page, seed: { pages?: number; prefs?: object; firstRun?: boolean; aiReplies?: string[]; aiHold?: boolean; categories?: object[]; classics?: boolean; calendars?: object[]; events?: object[]; assign?: object; icons?: Record<string, string>; checkboxes?: object[]; tasks?: object[]; update?: string; backupFailure?: string; rows?: number; archive?: string; versions?: object[]; web?: string } = {}) {
  await page.route("http://carnet.localhost/**", async (route) => {
    // Aperçu d'un dossier de code, isolé comme le fait `code.rs`.
    const [, id, path] = /^\/code\/([^/]+)\/(.+)$/.exec(new URL(route.request().url()).pathname) ?? [];
    const body = id && (await page.evaluate(([i, p]) => (window as unknown as { __carnetFile: (i: string, p: string) => string | null }).__carnetFile(i, p), [id, decodeURIComponent(path)] as const).catch(() => null)); // Test fini pendant un chargement.
    if (typeof body !== "string") return route.fulfill({ status: 404 });
    const type = path.endsWith(".css") ? "text/css" : path.endsWith(".js") ? "text/javascript" : "text/html";
    const own = `http://carnet.localhost/code/${id}/`;
    await route.fulfill({ body: type === "text/html" ? body.replace(/^<!doctype html>/i, (d) => d + PRELUDE).replaceAll("<script ", "<script crossorigin ") : body, contentType: `${type}; charset=utf-8`, headers: { "Access-Control-Allow-Origin": "*", "Content-Security-Policy": `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' ${own}; style-src 'unsafe-inline' ${own}` } });
  });
  await page.addInitScript(
    ([fake, s, news]) => {
      const { prefs, ...rest } = s as { prefs?: object };
      (window as unknown as { __CARNET_SEED__: object }).__CARNET_SEED__ = rest;
      // Pas de « Quoi de neuf » au démarrage des tests.
      localStorage.setItem("carnet.newsSeen", news as string);
      if (prefs) localStorage.setItem("carnet.prefs", JSON.stringify(prefs));
      new Function(fake as string)();
    },
    [FAKE, seed, NEWS_ID] as const,
  );
  await page.goto("/");
  await page.locator(seed.firstRun ? ".onboarding" : ".sidebar").waitFor();
}
