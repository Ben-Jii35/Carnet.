import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

async function addColumn(page: Page, type: string, name: string) {
  await page.getByTitle("Ajouter une propriété").click();
  await page.locator(".popover").getByRole("button", { name: type, exact: true }).click();
  // Les réglages s'ouvrent tout seuls, nom sélectionné.
  await expect(page.locator(".prop-menu .picker-input")).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
}

async function fill(page: Page, row: number, col: number, value: string) {
  await page.locator(".db-table tbody tr").nth(row).locator("td").nth(col).locator(".cell-text").click();
  await page.locator(".cell-input").fill(value);
  await page.keyboard.press("Enter");
}

test("colonne calculée et total : tout suit quand une valeur ou un nom change", async ({ page }) => {
  await openApp(page);
  await page.getByTitle("Modèles et import").click();
  await page.getByRole("menuitem", { name: "Base de données" }).click();
  for (const name of ["Pommes", "Poires"]) {
    await page.getByRole("button", { name: "+ Nouvelle ligne" }).click();
    await page.locator(".modal input").fill(name);
    await page.keyboard.press("Enter");
    await expect(page.locator(".modal")).toHaveCount(0);
  }
  for (const name of ["Prix", "Quantité"]) {
    await addColumn(page, "Nombre", name);
    await page.keyboard.press("Escape");
  }
  await fill(page, 0, 2, "2");
  await fill(page, 0, 3, "3");
  await fill(page, 1, 2, "10");
  await fill(page, 1, 3, "1");

  await addColumn(page, "Formule", "Total");
  await page.getByRole("button", { name: "Prix × Quantité" }).click();
  await expect(page.locator(".formula-preview")).toHaveText("Pommes : 6");
  await page.locator(".prop-menu textarea").fill("[Prix] * [Rien]");
  await expect(page.locator(".formula-preview")).toHaveText("Propriété inconnue : Rien");
  await page.locator(".prop-menu textarea").fill("[Prix] * [Quantité]");
  await page.keyboard.press("Escape");
  const totals = page.locator(".db-table tbody td.cell-formula");
  await expect(totals).toHaveText(["6", "10"]);

  await page.getByRole("button", { name: "Calculer Total" }).click();
  await page.getByRole("button", { name: "Somme", exact: true }).click();
  const foot = page.locator(".db-table tfoot td").nth(4);
  await expect(foot).toHaveText("Somme 16");

  await fill(page, 0, 3, "5");
  await expect(totals).toHaveText(["10", "10"]);
  await expect(foot).toHaveText("Somme 20");

  await page.locator(".th-btn", { hasText: "Prix" }).click();
  await page.keyboard.type("Prix HT");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(totals).toHaveText(["10", "10"]);
  await page.locator(".th-btn", { hasText: "Total" }).click();
  await expect(page.locator(".prop-menu textarea")).toHaveValue("[Prix HT] * [Quantité]");
  await page.keyboard.press("Escape");

  // Tout est enregistré : on quitte la base et on y revient.
  await page.locator(".sidebar").getByText("Accueil", { exact: true }).click();
  await expect(page.locator(".database")).toHaveCount(0);
  await page.locator(".sidebar").getByText("Sans titre").first().click();
  await expect(foot).toHaveText("Somme 20");
});
