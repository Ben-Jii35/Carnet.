import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openApp } from "./helpers";

const titles = (page: Page) => page.locator(".db-table tbody .row-open");
const statuses = (page: Page) => page.locator(".db-table tbody td.cell-select");
const check = (page: Page, name: string) => page.getByRole("checkbox", { name: `Sélectionner ${name}` });

async function createTable(page: Page, names: string[]) {
  await openApp(page);
  await page.getByTitle("Modèles et import").click();
  await page.getByRole("menuitem", { name: "Base de données" }).click();
  for (const name of names) {
    await page.getByRole("button", { name: "+ Nouvelle ligne" }).click();
    await page.locator(".modal input").fill(name);
    await page.keyboard.press("Enter");
    await expect(page.locator(".modal")).toHaveCount(0);
  }
  await expect(titles(page)).toHaveText(names);
}

test("plusieurs lignes : plage avec Maj, propriété commune, corbeille, et Ctrl Z défait tout", async ({ page }) => {
  await createTable(page, ["A", "B", "C", "D"]);
  await check(page, "A").click();
  await check(page, "C").click({ modifiers: ["Shift"] });
  const bar = page.getByRole("toolbar", { name: "Lignes sélectionnées" });
  await expect(bar).toContainText("3 sélectionnées");
  // « Vide » est volontairement effacé : hors de ce contrôle.
  expect((await new AxeBuilder({ page }).include(".db-table-area").exclude(".placeholder").analyze()).violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.html}`))).toEqual([]);

  await bar.getByRole("button", { name: "Modifier" }).click();
  await page.locator(".bulk-field", { hasText: "Statut" }).locator(".cell-btn").click();
  await page.locator(".picker-row", { hasText: "En cours" }).click();
  await expect(statuses(page)).toHaveText(["En cours", "En cours", "En cours", "Vide"]);
  // Échap ferme d'abord la liste, puis le panneau ; la sélection reste.
  await page.keyboard.press("Escape");
  await expect(page.locator(".popover")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".popover")).toHaveCount(0);
  await expect(bar).toContainText("3 sélectionnées");

  // Une ligne sans statut parmi les cochées : le panneau le dit.
  await check(page, "D").click();
  await bar.getByRole("button", { name: "Modifier" }).click();
  await expect(page.locator(".bulk-field", { hasText: "Statut" })).toContainText("Valeurs différentes");
  await page.keyboard.press("Escape");
  await check(page, "D").click();

  await page.keyboard.press("Delete");
  await expect(titles(page)).toHaveText(["D"]);
  await expect(bar).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(titles(page)).toHaveText(["A", "B", "C", "D"]);
  await page.keyboard.press("Control+z");
  await expect(statuses(page)).toHaveText(["Vide", "Vide", "Vide", "Vide"]);
  await page.keyboard.press("Control+Shift+z");
  await expect(statuses(page)).toHaveText(["En cours", "En cours", "En cours", "Vide"]);

  // Le bouton du message défait aussi la mise à la corbeille.
  await check(page, "D").click();
  await bar.getByRole("button", { name: "Mettre à la corbeille" }).click();
  await expect(titles(page)).toHaveText(["A", "B", "C"]);
  await page.locator(".toast", { hasText: "1 ligne mise" }).getByRole("button", { name: "Annuler" }).click();
  await expect(titles(page)).toHaveText(["A", "B", "C", "D"]);
});

test("Ctrl Z : propriété supprimée, renommage, et la frappe d'un champ reste à lui", async ({ page }) => {
  await createTable(page, ["A"]);
  await statuses(page).locator(".cell-btn").click();
  await page.locator(".picker-row", { hasText: "Terminé" }).click();
  await page.keyboard.press("Escape");
  await page.locator(".th-btn", { hasText: "Statut" }).click();
  await page.getByRole("button", { name: "Supprimer la propriété" }).click();
  await page.locator(".prop-menu").getByRole("button", { name: "Supprimer", exact: true }).click();
  await expect(statuses(page)).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(statuses(page)).toHaveText(["Terminé"]);

  await page.locator(".db-table tbody tr").hover();
  await page.getByTitle("Renommer", { exact: true }).click();
  await page.locator(".cell-input").fill("Autre nom");
  await page.keyboard.press("Control+z"); // annule la frappe, pas la base
  await expect(statuses(page)).toHaveText(["Terminé"]);
  await page.locator(".cell-input").fill("Autre nom");
  await page.keyboard.press("Enter");
  await expect(titles(page)).toHaveText(["Autre nom"]);
  await page.keyboard.press("Control+z");
  await expect(titles(page)).toHaveText(["A"]);
});

test("largeur des colonnes : glisser, retrouver en revenant, double-clic pour l'automatique", async ({ page }) => {
  await createTable(page, ["A"]);
  const name = page.locator("th.title-cell");
  const status = page.locator("th", { hasText: "Statut" });
  const width = async (l: typeof name) => Math.round((await l.boundingBox())!.width);
  const [n0, s0] = [await width(name), await width(status)];
  const drag = async (dx: number) => {
    const h = (await page.getByRole("separator", { name: "Largeur de Nom" }).boundingBox())!;
    await page.mouse.move(h.x + 4, h.y + 10);
    await page.mouse.down();
    await page.mouse.move(h.x + 4 + dx, h.y + 10, { steps: 5 });
    await page.mouse.up();
  };
  await drag(-100);
  expect(Math.abs((await width(name)) - (n0 - 100))).toBeLessThanOrEqual(2);
  expect(Math.abs((await width(status)) - s0)).toBeLessThanOrEqual(2);
  await drag(-5000);
  expect(await width(name)).toBeLessThanOrEqual(62);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => Math.abs((await width(name)) - (n0 - 100))).toBeLessThanOrEqual(2);

  await page.locator(".sidebar").getByText("Accueil", { exact: true }).click();
  await expect(page.locator(".database")).toHaveCount(0);
  await page.locator(".sidebar").getByText("Sans titre").first().click();
  await expect(titles(page)).toHaveCount(1);
  expect(Math.abs((await width(name)) - (n0 - 100))).toBeLessThanOrEqual(2);
  await page.getByRole("separator", { name: "Largeur de Nom" }).dblclick();
  await expect.poll(() => width(name)).toBe(n0);
});
