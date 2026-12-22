import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

async function openPage(page: Page, seed: object = {}) {
  await openApp(page, { pages: 1, classics: true, ...seed });
  await page.locator(".sidebar").getByText("Page 0", { exact: true }).first().click();
  await page.locator(".page-props").waitFor();
}

test("classiques : créés d'office, avec leur icône", async ({ page }) => {
  await openPage(page);
  await expect(page.locator(".sidebar .cat-icon svg")).toHaveCount(6);
  await page.getByRole("button", { name: "Propriété", exact: true }).click();
  await expect(page.locator(".prop-option")).toHaveText([/Statut/, /Priorité/, /Échéance/, /Type/, /Responsable/, /Lien/]);

  // Ajouter « Statut » ouvre directement ses choix.
  await page.locator(".prop-option", { hasText: "Statut" }).click();
  await page.getByRole("option", { name: "En cours" }).click();
  await expect(page.locator(".prop-select .tag")).toHaveText("En cours");
});

test("propriété : création avec couleur et icône choisies", async ({ page }) => {
  await openPage(page);
  await page.getByRole("button", { name: "Propriété", exact: true }).click();
  await page.getByRole("button", { name: "Nouvelle propriété…" }).click();
  await page.getByLabel("Nom", { exact: true }).fill("Humeur");
  await page.getByLabel("Choix 1", { exact: true }).fill("Bien");
  await page.getByLabel("Choix 2", { exact: true }).fill("Bof");
  await page.getByRole("button", { name: "Couleur #c14c8a" }).click();
  await page.getByRole("button", { name: "Icône heart" }).click();
  await page.getByRole("button", { name: "Créer", exact: true }).click();
  await page.getByRole("option", { name: "Bof" }).click();
  const row = page.locator(".page-prop", { hasText: "Humeur" });
  await expect(row.locator(".prop-select")).toHaveText("Bof");
  await expect(row.locator(".look-tile")).toHaveAttribute("style", /#c14c8a/);
});

test("catégorie : création automatique puis changement à la main", async ({ page }) => {
  await openPage(page, { classics: false });
  await page.locator(".page-props .cat-add").click();
  await page.getByPlaceholder("Chercher ou créer…").fill("Voyage");
  await page.keyboard.press("Enter");
  await expect(page.locator(".page-props .cat-chip")).toHaveText("Voyage");
  await page.getByRole("button", { name: "Modifier Voyage" }).click();
  await expect(page.getByRole("button", { name: "Icône automatique" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Couleur #1f8f8f" }).click();
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.locator(".page-props .cat-chip")).toHaveAttribute("style", /#1f8f8f/);
});

for (const theme of ["light", "dark"] as const)
  test(`couleur et icône : accessibilité (${theme})`, async ({ page }) => {
    await openPage(page);
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.getByRole("button", { name: "Propriété", exact: true }).click();
    await page.getByRole("button", { name: "Nouvelle propriété…" }).click();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
