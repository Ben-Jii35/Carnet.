import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const heads = (page: Page) => page.locator(".board-head > span:first-child");

async function createKanban(page: Page) {
  await openApp(page);
  await page.getByTitle("Modèles et import").click();
  await page.getByRole("menuitem", { name: "Base de données" }).click();
  await page.getByTitle("Ajouter une vue").click();
  await page.getByRole("menuitem", { name: "Vue Kanban" }).click();
  await expect(heads(page)).toHaveText(["Sans statut", "À faire", "En cours", "Terminé"]);
}

test("déplacer une colonne en la glissant, ou par son menu ; l'ordre est gardé", async ({ page }) => {
  await createKanban(page);
  const col = (name: string) => page.locator(".board-col", { hasText: name });
  await col("Terminé").locator(".board-head").dragTo(col("À faire"), { targetPosition: { x: 10, y: 20 } });
  await expect(heads(page)).toHaveText(["Sans statut", "Terminé", "À faire", "En cours"]);
  await col("Sans statut").locator(".board-menu").click();
  await expect(page.getByRole("menuitem")).toHaveText(["Déplacer à droite"]);
  await page.getByRole("menuitem").click();
  await expect(heads(page)).toHaveText(["Terminé", "Sans statut", "À faire", "En cours"]);
  // On quitte la page et on y revient : l'ordre vient de la vue enregistrée.
  await page.locator(".sidebar").getByText("Accueil", { exact: true }).click();
  await expect(page.locator(".board")).toHaveCount(0);
  await page.locator(".sidebar").getByText("Sans titre").first().click();
  await expect(heads(page)).toHaveText(["Terminé", "Sans statut", "À faire", "En cours"]);
});

test("une carte change toujours de colonne en la glissant", async ({ page }) => {
  await createKanban(page);
  await page.locator(".board-col", { hasText: "À faire" }).getByRole("button", { name: "+ Nouvelle" }).click();
  await page.locator(".modal input").fill("Acheter du pain");
  await page.keyboard.press("Enter");
  const done = page.locator(".board-col", { hasText: "Terminé" });
  await page.locator(".board-card").dragTo(done);
  await expect(done.locator(".board-card")).toHaveText("Acheter du pain");
  await expect(heads(page)).toHaveText(["Sans statut", "À faire", "En cours", "Terminé"]);
});

test("toute la largeur : par défaut sur une base, bouton retenu, aucune colonne coupée", async ({ page }) => {
  await page.setViewportSize({ width: 1650, height: 820 });
  await createKanban(page);
  const body = page.locator(".page-body");
  const width = async () => (await body.boundingBox())!.width;
  const cut = () => page.locator(".board").evaluate((b) => b.scrollWidth > b.clientWidth);
  const button = page.getByRole("button", { name: "Utiliser toute la largeur" });
  await expect(button).toHaveAttribute("aria-pressed", "true");
  expect(await width()).toBeGreaterThan(1300);
  expect(await cut()).toBe(false);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  expect(await width()).toBe(1100);
  expect(await cut()).toBe(false);
  await page.keyboard.press("Control+n");
  await page.locator(".ProseMirror").waitFor();
  const normal = await width();
  await button.click();
  expect(await width()).toBeGreaterThan(normal + 300);
  expect(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("carnet.fullWidth")!)))).toEqual([false, true]);
});

test("le menu de la page s'ouvre sous son bouton, et rien ne se surligne au double-clic", async ({ page }) => {
  await createKanban(page);
  const more = page.getByTitle("Options de la page");
  await more.click();
  const [b, m] = [(await more.boundingBox())!, (await page.locator(".menu").boundingBox())!];
  expect(Math.abs(b.x + b.width - (m.x + m.width))).toBeLessThan(2);
  await page.keyboard.press("Escape");
  await page.locator(".board-head").nth(1).dblclick();
  expect(await page.evaluate(() => String(getSelection()))).toBe("");
});

test("fiche ouverte depuis le Kanban : rien de vide, et les ajouts suivent les propriétés de la base", async ({ page }) => {
  await createKanban(page);
  await page.locator(".board-col", { hasText: "À faire" }).getByRole("button", { name: "+ Nouvelle" }).click();
  await page.locator(".modal input").fill("Acheter du pain");
  await page.keyboard.press("Enter");
  await page.locator(".board-card").click();
  await expect(page.locator(".row-props")).toContainText("Statut");
  await expect(page.locator(".page-props")).toHaveCount(0);

  await page.locator(".page-title").hover();
  await page.getByRole("button", { name: "Ajouter une catégorie", exact: true }).click();
  await page.getByPlaceholder("Chercher ou créer…").fill("Courses");
  await page.keyboard.press("Enter");
  await expect(page.locator(".page-props .cat-chip")).toHaveText("Courses");
  await expect(page.locator(".row-props")).toHaveCSS("border-bottom-width", "0px");
});
