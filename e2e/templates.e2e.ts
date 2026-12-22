import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const openPicker = async (page: Page) => {
  await page.keyboard.press("Control+k");
  await page.keyboard.type("depuis un modèle");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Nouvelle page depuis un modèle" });
  await dialog.waitFor();
  return dialog;
};

const audit = async (page: Page) => {
  const r = await new AxeBuilder({ page }).include(".modal").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
};

test("modèles : vide au départ, puis créer, utiliser et retirer un modèle", async ({ page }) => {
  await openApp(page);
  let dialog = await openPicker(page);
  await expect(dialog).toContainText("Aucun modèle pour l'instant");
  await expect(dialog.locator(".tpl-card")).toHaveCount(0);
  await audit(page);

  await dialog.getByRole("button", { name: "Créer un modèle" }).click();
  await expect(page.locator(".page-topbar .badge")).toHaveText("Modèle");
  await page.locator(".page-title").first().fill("Réunion");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toBeFocused();
  await page.keyboard.type("Semaine {{semaine}}, à préparer");

  dialog = await openPicker(page);
  const card = dialog.locator(".tpl-card");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Réunion");
  // L'aperçu montre les dernières frappes.
  await expect(card).toContainText("à préparer");
  await audit(page);

  await card.getByRole("button", { name: "Réunion", exact: true }).click();
  await expect(page.locator(".page-title").first()).toHaveValue("Réunion");
  await expect(page.locator(".page-topbar .badge")).toHaveCount(0);
  await expect(page.locator(".ProseMirror")).toContainText(/Semaine \d+, à préparer/);

  dialog = await openPicker(page);
  await dialog.locator(".tpl-card").hover();
  await dialog.getByRole("button", { name: "Retirer des modèles" }).click();
  await expect(dialog).toContainText("Aucun modèle pour l'instant");
});

test("la note du jour garde sa mise en page sans aucun modèle", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+Shift+J");
  await expect(page.locator(".ProseMirror")).toContainText("Priorités");
});
