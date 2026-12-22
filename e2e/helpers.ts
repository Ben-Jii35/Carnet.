import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";

const FAKE = readFileSync(join(import.meta.dirname, "fake-tauri.js"), "utf8");
const NEWS_ID = /NEWS_ID = "([^"]+)"/.exec(readFileSync(join(import.meta.dirname, "../src/components/common/WhatsNew.tsx"), "utf8"))![1];

/** Ouvre Carnet avec le faux cœur ; `seed.pages` crée un coffre de N pages. */
export async function openApp(page: Page, seed: { pages?: number; prefs?: object; firstRun?: boolean; aiReplies?: string[]; aiHold?: boolean; categories?: object[]; classics?: boolean; calendars?: object[]; events?: object[]; assign?: object; icons?: Record<string, string>; checkboxes?: object[]; tasks?: object[]; update?: string; backupFailure?: string; rows?: number; archive?: string; versions?: object[] } = {}) {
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
