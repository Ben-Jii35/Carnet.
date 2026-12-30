import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

type Fake = { __carnetEmit: (e: string, payload?: unknown) => void; __carnetCalls: string[] };
const emit = (page: Page, event: string) => page.evaluate((e) => (window as unknown as Fake).__carnetEmit(e), event);
const calls = (page: Page) => page.evaluate(() => (window as unknown as Fake).__carnetCalls);

test("fermer la fenêtre : Carnet reste actif, la frappe en attente est enregistrée", async ({ page }) => {
  await openApp(page, { pages: 1 });
  await expect.poll(() => calls(page)).toContain("tray_set");
  await page.locator(".sidebar").getByText("Page 0", { exact: true }).click();
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("Bonjour");
  await emit(page, "tauri://close-requested");
  await expect.poll(() => calls(page)).toContain("window_hide");
  const done = await calls(page);
  expect(done.indexOf("page_save_content")).toBeGreaterThan(-1);
  expect(done.indexOf("page_save_content")).toBeLessThan(done.indexOf("window_hide"));
  expect(done).not.toContain("plugin:window|destroy");
});

test("fermer la fenêtre : réglage « Quitter Carnet », ou aucun coffre ouvert", async ({ page, context }) => {
  await openApp(page);
  await page.keyboard.press("Control+,");
  const closing = page.locator(".card", { hasText: "En fermant la fenêtre" });
  await closing.getByRole("button", { name: "Quitter Carnet" }).click();
  await emit(page, "tauri://close-requested");
  await expect.poll(() => calls(page)).toContain("plugin:window|destroy");
  expect(await calls(page)).not.toContain("window_hide");

  const fresh = await context.newPage();
  await openApp(fresh, { firstRun: true });
  await emit(fresh, "tauri://close-requested");
  await expect.poll(() => calls(fresh)).toContain("plugin:window|destroy");
});

test("quitter depuis l'icône : enregistre puis quitte", async ({ page }) => {
  await openApp(page);
  await emit(page, "quit-requested");
  await expect.poll(() => calls(page)).toContain("app_quit");
});

test("rappel : sonne au réveil envoyé par le cœur, une seule fois", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-22T13:59:50+01:00") });
  await openApp(page, { tasks: [{ title: "Appeler Léa", due: "2026-12-22T14:00:00" }] });
  // L'horloge avance sans que les minuteurs de la page tournent, comme fenêtre cachée.
  await page.clock.setFixedTime(new Date("2026-12-22T14:00:05+01:00"));
  await emit(page, "background-tick");
  await emit(page, "background-tick");
  await expect(page.locator(".toast", { hasText: "Appeler Léa" })).toHaveCount(1);
});

test("nouvelle version : annoncée, masquable, et vérification désactivable", async ({ page }) => {
  await page.clock.install();
  await openApp(page, { update: "9.9.9" });
  await page.clock.runFor(6000);
  const notice = page.locator(".update-notice");
  await expect(notice).toContainText("Version 9.9.9 disponible");
  await notice.getByRole("button", { name: "Version 9.9.9 disponible" }).click();
  await expect(page.getByText("La version 9.9.9 est disponible.")).toBeVisible();
  await notice.getByRole("button", { name: "Masquer" }).click();
  await expect(notice).toHaveCount(0);
});

test("vérification des mises à jour coupée : aucune requête", async ({ page }) => {
  await page.clock.install();
  await openApp(page, { update: "9.9.9", prefs: { checkUpdates: false } });
  await page.clock.runFor(60_000);
  expect(await calls(page)).not.toContain("update_check");
});

test("menu contextuel de la barre latérale : entièrement visible", async ({ page }) => {
  await openApp(page, { pages: 3 });
  await page.locator(".sidebar").getByText("Page 0", { exact: true }).click({ button: "right" });
  const menu = page.locator(".menu");
  await menu.waitFor();
  // Rendu hors de la barre latérale : rien ne peut le couper.
  expect(await menu.evaluate((m) => m.parentElement === document.body)).toBe(true);
  const last = menu.locator(".menu-item").last();
  const box = (await last.boundingBox())!;
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".menu-item")?.textContent ?? "", [box.x + box.width - 6, box.y + box.height / 2]);
  expect(hit).toBe(await last.textContent());
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

test("barre repliée : le menu contextuel n'est pas coupé non plus", async ({ page }) => {
  await openApp(page, { pages: 3 });
  await page.keyboard.press("Control+\\");
  await page.mouse.move(2, 400);
  await page.locator(".layout.peek").waitFor();
  await page.locator(".sidebar").getByText("Page 0", { exact: true }).click({ button: "right" });
  const item = page.locator(".menu .menu-item").last();
  const box = (await item.boundingBox())!;
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".menu-item")?.textContent ?? "", [box.x + box.width - 6, box.y + box.height / 2]);
  expect(hit).toBe(await item.textContent());
});

test("menus : une icône devant chaque entrée", async ({ page }) => {
  await openApp(page, { pages: 3 });
  const items = page.locator(".menu .menu-item");
  const withIcon = page.locator(".menu .menu-item > svg.icon:first-child");
  await page.locator(".side-split .narrow-btn").click();
  await expect(items).toHaveCount(11);
  await expect(withIcon).toHaveCount(11);
  await page.keyboard.press("Escape");
  await page.locator(".sidebar").getByText("Page 0", { exact: true }).click({ button: "right" });
  await expect(items.first()).toBeVisible();
  await expect(withIcon).toHaveCount(await items.count());
});

test("barre de titre intégrée : réduire, agrandir et fermer, même avec une fenêtre modale", async ({ page }) => {
  await openApp(page, { pages: 1 });
  const called = (c: string) => page.evaluate((cmd) => (window as unknown as { __carnetCalls: string[] }).__carnetCalls.includes(cmd), `plugin:window|${c}`);
  await page.getByRole("button", { name: "Réduire la fenêtre" }).click();
  expect(await called("minimize")).toBe(true);
  await page.getByRole("button", { name: "Agrandir la fenêtre" }).click();
  expect(await called("toggle_maximize")).toBe(true);
  await page.keyboard.press("Control+k");
  await page.locator(".modal-backdrop, .palette").first().waitFor();
  await page.getByRole("button", { name: "Fermer la fenêtre" }).click();
  expect(await called("close")).toBe(true);
});

test("barre de titre intégrée : zone de déplacement libre, rien sous les boutons", async ({ page }) => {
  await openApp(page, { pages: 1 });
  await page.locator(".sidebar").getByText("Page 0", { exact: true }).click();
  await page.locator(".page-topbar").waitFor();
  const drag = () => page.evaluate(() => document.elementFromPoint(innerWidth / 2, 12)?.hasAttribute("data-tauri-drag-region"));
  expect(await drag()).toBe(true);
  const bar = (await page.locator(".window-controls").boundingBox())!;
  expect(bar.x + bar.width).toBe(1280);
  expect((await page.locator(".page-topbar").boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  await page.keyboard.press("Control+\\");
  expect(await drag()).toBe(true);
  await page.locator(".sidebar-open").click();
  await expect(page.locator(".layout.collapsed")).toHaveCount(0);
});
