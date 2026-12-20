import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test("créer une page, écrire, la retrouver avec Ctrl K", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+n");
  const title = page.locator(".page-title").first();
  await title.waitFor();
  await title.fill("Liste de courses");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toBeFocused();
  await page.keyboard.type("Acheter des pommes et du pain");
  await expect(page.locator(".ProseMirror")).toContainText("Acheter des pommes");
  await expect(page.locator(".sidebar")).toContainText("Liste de courses");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("pommes");
  await expect(page.locator(".palette")).toContainText("Liste de courses");
});
