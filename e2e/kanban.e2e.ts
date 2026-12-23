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

async function addCard(page: Page, column: string, title: string) {
  await page.locator(".board-col", { hasText: column }).getByRole("button", { name: "+ Nouvelle" }).click();
  await page.locator(".modal input").fill(title);
  await page.keyboard.press("Enter");
  await expect(page.locator(".board-card", { hasText: title })).toBeVisible();
}

test("colonne : couleur, nom, ajout, et suppression qui garde les fiches et s'annule", async ({ page }) => {
  await createKanban(page);
  await addCard(page, "En cours", "Test");
  await page.getByRole("button", { name: "Options de la colonne Terminé" }).click();
  await page.getByRole("button", { name: "Rouge" }).click();
  await expect(page.locator(".board-head .tag", { hasText: "Terminé" })).toHaveClass(/tag-red/);
  // Le nom saisi est gardé en cliquant à côté.
  await page.locator(".choice-editor input").fill("Fini");
  await page.locator(".page-title").click();
  await expect(heads(page)).toHaveText(["Sans statut", "À faire", "En cours", "Fini"]);

  await page.getByRole("button", { name: "Ajouter une colonne" }).click();
  await page.locator(".modal input").fill("Annulé");
  await page.keyboard.press("Enter");
  await expect(heads(page)).toHaveText(["Sans statut", "À faire", "En cours", "Fini", "Annulé"]);
  const colors = await page.locator(".board-head .tag").evaluateAll((els) => els.map((e) => e.className));
  expect(new Set(colors).size).toBe(4);

  await page.locator(".board-head", { hasText: "En cours" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Supprimer la colonne" }).click();
  await expect(page.locator(".board-col", { hasText: "Sans statut" }).locator(".board-card")).toHaveText("Test");
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".board-col", { hasText: "En cours" }).locator(".board-card")).toHaveText("Test");
});

test("carte : renommer, déplacer, dupliquer et mettre à la corbeille sans l'ouvrir", async ({ page }) => {
  await createKanban(page);
  await addCard(page, "À faire", "Test");
  await page.locator(".board-card").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renommer" }).click();
  await page.locator(".modal input").fill("Essai");
  await page.keyboard.press("Enter");
  await expect(page.locator(".board-card")).toHaveText("Essai");

  await page.locator(".board-card").hover();
  await page.getByRole("button", { name: "Options de Essai" }).click();
  await page.getByRole("menuitem", { name: "Déplacer vers « Terminé »" }).click();
  const done = page.locator(".board-col", { hasText: "Terminé" });
  await expect(done.locator(".board-card")).toHaveText("Essai");

  await page.locator(".board-card").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Dupliquer" }).click();
  await expect(page.locator(".board-card")).toHaveCount(2);
  await page.locator(".board-card", { hasText: "copie" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mettre à la corbeille" }).click();
  await expect(page.locator(".board-card")).toHaveText("Essai");
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".board-card")).toHaveCount(2);
  await expect(page.locator(".board")).toBeVisible();
});

test("fiche ouverte : couleur d'une option, puis corbeille qui ramène au Kanban", async ({ page }) => {
  await createKanban(page);
  await addCard(page, "En cours", "Test");
  await page.locator(".board-card").click();
  await page.locator(".row-props .cell-btn").first().click();
  await page.getByRole("button", { name: "Modifier l'option En cours" }).click();
  await page.getByRole("button", { name: "Rose" }).click();
  await expect(page.locator(".row-props .tag")).toHaveClass(/tag-pink/);
  await page.keyboard.press("Escape");
  await expect(page.locator(".popover")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByTitle("Options de la page").click();
  await page.getByRole("menuitem", { name: "Mettre à la corbeille" }).click();
  await expect(page.locator(".board-head .tag", { hasText: "En cours" })).toHaveClass(/tag-pink/);
  await expect(page.locator(".board-card")).toHaveCount(0);
});

test("choisir une option depuis une carte n'ouvre pas la fiche", async ({ page }) => {
  await createKanban(page);
  await page.getByRole("button", { name: "Tableau", exact: true }).click();
  await page.getByTitle("Ajouter une propriété").click();
  await page.getByRole("button", { name: "Sélection", exact: true }).click();
  await page.getByRole("button", { name: "+ Ajouter une option" }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "+ Nouvelle ligne" }).click();
  await page.locator(".modal input").fill("Test");
  await page.keyboard.press("Enter");
  await page.locator("tbody .col-select .cell-btn").last().click();
  await page.locator(".popover .picker-row").first().click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Kanban", exact: true }).click();
  await page.locator(".board-card .cell-btn").click();
  await page.locator(".popover .picker-row").first().click();
  await expect(page.locator(".board")).toBeVisible();
  await expect(page.locator(".board-card .tag")).toHaveCount(0);
});

test("choix des paramètres absents d'une base : un bouton les ajoute, clic droit pour en supprimer un", async ({ page }) => {
  await createKanban(page);
  await page.evaluate(async () => {
    const { invoke } = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a: object) => Promise<unknown> } }).__TAURI_INTERNALS__;
    await invoke("page_property_create", { name: "Statut", kind: "select", options: { choices: [{ id: "x", name: "En attente", color: "orange" }] } });
  });
  await page.locator(".sidebar").getByText("Paramètres").click();
  await page.getByRole("button", { name: "Catégories et propriétés" }).click();
  await page.getByRole("button", { name: "Ajouter à mes bases : En attente" }).click();
  await expect(page.getByRole("button", { name: /Ajouter à mes bases/ })).toHaveCount(0);
  await page.locator(".sidebar").getByText("Sans titre").first().click();
  await expect(heads(page)).toHaveText(["Sans statut", "À faire", "En cours", "Terminé", "En attente"]);

  await addCard(page, "En attente", "Test");
  await page.locator(".board-card").click();
  await page.locator(".row-props .cell-btn").first().click();
  await page.locator(".picker-line", { hasText: "En cours" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Supprimer l'option" }).click();
  await expect(page.locator(".picker-line")).toHaveText(["À faire", "Terminé", /En attente/]);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".row-props .tag")).toHaveText("En attente");
});
