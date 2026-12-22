import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test("accueil : « Rechercher » et « Note du jour » ne sont pas en double", async ({ page }) => {
  await openApp(page);
  const home = page.locator(".home");
  await expect(home.locator(".home-quick")).toBeVisible();
  await expect(home.getByRole("button", { name: "Rechercher" })).toHaveCount(0);
  await expect(home.locator(".home-quick").getByRole("button", { name: "Note du jour" })).toHaveCount(0);
  await expect(home.locator(".journal-preview")).toBeVisible();
});

test("accueil : les boutons reviennent quand la barre latérale ne les montre pas", async ({ page }) => {
  await openApp(page, { prefs: { sidebar: { hidden: ["search", "journal"] }, homeHidden: ["journal"] } });
  const home = page.locator(".home");
  await expect(home.locator(".home-quick").getByRole("button", { name: "Note du jour" })).toBeVisible();
  await home.getByRole("button", { name: "Rechercher" }).click();
  await expect(page.locator(".palette")).toBeVisible();
});
