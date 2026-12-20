import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test("français par défaut, anglais choisi dans Paramètres → Général", async ({ page }) => {
  await openApp(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page.keyboard.press("Control+,");
  await page.getByRole("button", { name: "English", exact: true }).click();
  // Le changement recharge la fenêtre.
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator(".sidebar")).toContainText("Home");
  await page.keyboard.press("Control+,");
  await expect(page.getByText("Appearance", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Français", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.locator(".sidebar")).toContainText("Accueil");
});

test.describe("système en anglais", () => {
  test.use({ locale: "en-US" });

  test("interface en anglais, tâche rapide en anglais", async ({ page }) => {
    await openApp(page);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.keyboard.press("Control+n");
    await expect(page.locator(".page-title").first()).toHaveAttribute("placeholder", "Untitled");
    await page.keyboard.press("Control+k");
    await expect(page.locator(".palette input")).toHaveAttribute("placeholder", /Search for a page/);
  });
});
