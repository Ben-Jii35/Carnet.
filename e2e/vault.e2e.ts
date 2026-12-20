import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test("premier lancement : créer un coffre au lieu d'en ouvrir un d'office", async ({ page }) => {
  await openApp(page, { firstRun: true });
  await expect(page.locator(".sidebar")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Ouvrir un coffre existant/ })).toBeVisible();
  await page.getByRole("button", { name: /Créer un coffre/ }).click();
  const name = page.getByLabel("Nom du coffre");
  await name.fill("Notes perso");
  await expect(page.locator(".onboarding code").first()).toHaveText("/home/test/Documents/Notes perso");
  await page.getByRole("button", { name: "Créer le coffre" }).click();
  await expect(page.locator(".sidebar")).toContainText("Notes perso");
});

test("changer de coffre depuis la barre latérale, puis rouvrir un récent", async ({ page }) => {
  await openApp(page);
  await page.locator(".vault-switcher").click();
  await page.getByText("Gérer les coffres…").click();
  await page.locator(".onboarding").waitFor();
  await expect(page.locator(".recent-vault")).toContainText("Coffre de test");
  await page.locator(".recent-open").first().click();
  await expect(page.locator(".sidebar")).toContainText("Coffre de test");
});
