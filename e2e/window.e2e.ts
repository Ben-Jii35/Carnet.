import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test("fermer la fenêtre : la fenêtre est bien détruite", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => (window as unknown as { __carnetEmit: (e: string) => void }).__carnetEmit("tauri://close-requested"));
  await expect.poll(() => page.evaluate(() => (window as unknown as { __carnetCalls: string[] }).__carnetCalls.includes("plugin:window|destroy"))).toBe(true);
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
  await expect(items).toHaveCount(9);
  await expect(withIcon).toHaveCount(9);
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
