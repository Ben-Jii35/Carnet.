import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

async function openPage(page: Page, seed: object = {}) {
  await openApp(page, { pages: 1, classics: true, ...seed });
  await page.locator(".sidebar").getByText("Page 0", { exact: true }).first().click();
  await page.locator(".page-title").waitFor();
}

/** Ajoute la première propriété ou catégorie depuis l'en-tête de la page. */
async function addFromHead(page: Page, name: string) {
  await page.locator(".page-title").hover();
  await page.getByRole("button", { name, exact: true }).click();
}

test("classiques : créés d'office, avec leur icône", async ({ page }) => {
  await openPage(page);
  await expect(page.locator(".sidebar .cat-icon svg")).toHaveCount(6);
  await addFromHead(page, "Ajouter une propriété");
  await expect(page.locator(".prop-option")).toHaveText([/Statut/, /Priorité/, /Échéance/, /Type/, /Responsable/, /Lien/]);

  // Ajouter « Statut » ouvre directement ses choix.
  await page.locator(".prop-option", { hasText: "Statut" }).click();
  await page.getByRole("option", { name: "En cours" }).click();
  await expect(page.locator(".prop-select .tag")).toHaveText("En cours");
});

test("page vide : rien sous le titre, ajout par le menu « … »", async ({ page }) => {
  await openPage(page);
  await expect(page.locator(".page-props")).toHaveCount(0);
  await page.getByTitle("Options de la page").click();
  await page.getByText("Ajouter une catégorie…", { exact: true }).click();
  await page.locator(".cat-option", { hasText: "Perso" }).getByRole("checkbox").check();
  await page.keyboard.press("Escape");
  await expect(page.locator(".page-props .cat-chip")).toHaveText("Perso");

  // Retirer la dernière catégorie vide de nouveau la zone.
  await page.getByRole("button", { name: "Retirer Perso" }).click();
  await expect(page.locator(".page-props")).toHaveCount(0);
});

test("barre latérale : flèche seulement avec des sous-pages", async ({ page }) => {
  await openPage(page);
  const row = page.locator(".tree-row", { hasText: "Page 0" });
  await expect(row).toBeVisible();
  await expect(page.locator(".twisty")).toHaveCount(0);
  await row.getByTitle("Nouvelle sous-page").click();
  await expect(row.locator(".twisty")).toBeVisible();
  await expect(page.locator(".twisty")).toHaveCount(1);
});

test("verrouillage : indice souple, sauf s'il donne le mot de passe", async ({ page }) => {
  await openPage(page);
  await page.getByTitle("Options de la page").click();
  await page.getByText("Verrouiller avec un mot de passe…").click();
  const modal = page.locator(".modal");
  await expect(modal).not.toContainText("Argon2id");
  await modal.getByLabel(/^Mot de passe/).fill("mon chat 2019");
  await modal.getByLabel("Confirmer").fill("mon chat 2019");
  await modal.getByLabel(/^Indice/).fill("Mon chat 2019 !");
  await modal.getByRole("checkbox").check();
  await modal.getByRole("button", { name: "Verrouiller", exact: true }).click();
  await expect(modal).toContainText("L'indice ne doit pas contenir le mot de passe.");
  await modal.getByLabel(/^Indice/).fill("chat");
  await modal.getByRole("button", { name: "Verrouiller", exact: true }).click();
  await expect(page.getByText("L'indice ne doit pas contenir le mot de passe.")).toHaveCount(0);
});

test("propriété : création avec couleur et icône choisies", async ({ page }) => {
  await openPage(page);
  await addFromHead(page, "Ajouter une propriété");
  await page.getByRole("button", { name: "Nouvelle propriété…" }).click();
  await page.getByLabel("Nom", { exact: true }).fill("Humeur");
  await page.getByLabel("Choix 1", { exact: true }).fill("Bien");
  await page.getByLabel("Choix 2", { exact: true }).fill("Bof");
  await page.getByRole("button", { name: "Couleur #c14c8a" }).click();
  await page.getByRole("button", { name: "Icône heart", exact: true }).click();
  await page.getByRole("button", { name: "Créer", exact: true }).click();
  await page.getByRole("option", { name: "Bof" }).click();
  const row = page.locator(".page-prop", { hasText: "Humeur" });
  await expect(row.locator(".prop-select")).toHaveText("Bof");
  await expect(row.locator(".look-tile")).toHaveAttribute("style", /#c14c8a/);
});

test("catégorie : création automatique puis changement à la main", async ({ page }) => {
  await openPage(page, { classics: false });
  await addFromHead(page, "Ajouter une catégorie");
  await page.getByPlaceholder("Chercher ou créer…").fill("Voyage");
  await page.keyboard.press("Enter");
  await expect(page.locator(".page-props .cat-chip")).toHaveText("Voyage");
  await page.getByRole("button", { name: "Modifier Voyage" }).click();
  await expect(page.getByRole("button", { name: "Icône automatique" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Couleur #1f8f8f" }).click();
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.locator(".page-props .cat-chip")).toHaveAttribute("style", /#1f8f8f/);
});

test("icône de page : au trait et colorée, à gauche du titre", async ({ page }) => {
  await openPage(page);
  await addFromHead(page, "Ajouter une icône");
  await page.getByRole("button", { name: "Icônes", exact: true }).click();
  await page.getByRole("button", { name: "Couleur #3fae7a" }).click();
  await page.getByPlaceholder("Chercher une icône…").fill("vélo");
  await page.getByRole("button", { name: "Icône bike" }).click();
  const icon = page.locator(".page-icon");
  await expect(icon.locator("svg")).toBeVisible();
  const [i, t] = [(await icon.boundingBox())!, (await page.locator(".page-title").boundingBox())!];
  expect(i.x + i.width).toBeLessThanOrEqual(t.x);
  expect(Math.abs(i.y + i.height / 2 - (t.y + t.height / 2))).toBeLessThan(4);
  await expect(page.locator(".tree-row", { hasText: "Page 0" }).locator(".page-line-icon")).toHaveAttribute("style", /#3fae7a/);

  // Changer la couleur garde le sélecteur ouvert ; un emoji remplace l'icône.
  await icon.click();
  await page.getByRole("button", { name: "Couleur #e57fb0" }).click();
  await expect(icon.locator(".page-line-icon")).toHaveAttribute("style", /#e57fb0/);
  await page.getByRole("button", { name: "Emojis", exact: true }).click();
  await page.getByPlaceholder(/coller/).fill("licorne");
  await page.keyboard.press("Enter");
  await expect(icon).toHaveText("🦄");
});

for (const theme of ["light", "dark"] as const)
  test(`couleur et icône : accessibilité (${theme})`, async ({ page }) => {
    await openPage(page);
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await addFromHead(page, "Ajouter une propriété");
    await page.getByRole("button", { name: "Nouvelle propriété…" }).click();
    // Les boutons de l'en-tête s'effacent en fondu : on mesure les contrastes une fois le fondu fini.
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
