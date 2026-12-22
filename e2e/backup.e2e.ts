import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test("sauvegarde manquée : l'alerte reste jusqu'à la réussite", async ({ page }) => {
  await openApp(page, { pages: 1, backupFailure: "Le dossier des sauvegardes est introuvable : /media/usb" });
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("/media/usb");
  await alert.getByRole("button", { name: "Réglages" }).click();
  await expect(page.getByRole("heading", { name: "Coffre et sauvegardes" })).toBeVisible();
  await page.screenshot({ path: "test-results/backup-alert.png" });
  await alert.getByRole("button", { name: "Réessayer" }).click();
  await expect(alert).toHaveCount(0);
  await expect(page.getByText("Sauvegarde réussie")).toBeVisible();
});

test("sans échec, aucune alerte", async ({ page }) => {
  await openApp(page, { pages: 1 });
  await expect(page.getByRole("alert")).toHaveCount(0);
});
