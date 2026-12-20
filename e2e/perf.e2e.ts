import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

// Gros coffre : 5 000 pages. Les seuils sont larges (machines de CI lentes) : ils attrapent
// une régression d'un ordre de grandeur, pas quelques millisecondes.
test("5 000 pages : démarrage, palette et ouverture restent rapides", async ({ page }) => {
  const t0 = Date.now();
  await openApp(page, { pages: 5000 });
  await expect(page.locator(".sidebar [role=treeitem]").first()).toBeVisible();
  const boot = Date.now() - t0;

  const t1 = Date.now();
  await page.keyboard.press("Control+k");
  await page.keyboard.type("Page 4321");
  await expect(page.locator(".palette")).toContainText("Page 4321");
  const palette = Date.now() - t1;

  const t2 = Date.now();
  await page.keyboard.press("Enter");
  await expect(page.locator(".page-title").first()).toHaveValue("Page 4321");
  const open = Date.now() - t2;

  // Frappe : une saisie ne doit pas recalculer toute l'arborescence.
  await page.locator(".ProseMirror").click();
  const t3 = Date.now();
  await page.keyboard.type("Un peu de texte tapé au clavier pour mesurer la fluidité.");
  const typing = Date.now() - t3;

  console.log(`démarrage ${boot} ms · palette ${palette} ms · ouverture ${open} ms · frappe ${typing} ms`);
  expect(boot).toBeLessThan(8000);
  expect(palette).toBeLessThan(3000);
  expect(open).toBeLessThan(3000);
  expect(typing).toBeLessThan(6000);
});
