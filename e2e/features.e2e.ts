import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test("menu / : insérer un titre", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+n");
  await page.locator(".page-title").first().fill("Essai");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toBeFocused();
  await page.keyboard.type("/");
  await page.locator(".slash-menu").waitFor();
  await page.keyboard.type("h1");
  await expect(page.locator(".slash-item.selected")).toContainText("Titre 1");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Grand titre");
  await expect(page.locator(".ProseMirror h1")).toHaveText("Grand titre");
});

test("fenêtre Importer : les sources, Échap pour fermer", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("Importer depuis");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Importer" });
  for (const s of ["Notion", "Obsidian", "Dossier Markdown", "Fichiers Markdown", "Tableau Excel ou CSV"]) await expect(dialog).toContainText(s);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("Ctrl K propose d'enregistrer une adresse web", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("exemple.fr/article");
  await expect(page.locator(".palette")).toContainText("Enregistrer la page web exemple.fr/article");
});

test("Paramètres → Web clipper : jeton affiché quand la réception est activée", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+,");
  await page.getByText("Web clipper", { exact: true }).first().click();
  await page.getByLabel("Recevoir les pages de l'extension").check();
  await expect(page.getByLabel("Jeton de l'extension")).toHaveText(/^[0-9a-f]{32}$/);
});

test("clavier : la barre latérale se parcourt avec les flèches", async ({ page }) => {
  await openApp(page, { pages: 20 });
  const first = page.locator(".sidebar [role=treeitem]").first();
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".sidebar [role=treeitem]").nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".page-title").first()).toHaveValue("Page 10");
});

test("fenêtre : le focus y entre, Tab y reste, il revient à la fermeture", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+,");
  const btn = page.getByRole("button", { name: /Importer \(Notion/ });
  await page.getByText("Coffre et sauvegardes", { exact: true }).first().click();
  await btn.click();
  const dialog = page.getByRole("dialog", { name: "Importer" });
  await expect(dialog).toBeFocused();
  for (let i = 0; i < 7; i++) await page.keyboard.press("Tab");
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(btn).toBeFocused();
});

test("Paramètres → Sauvegardes : fréquence en semaines et en mois", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+,");
  await page.getByText("Coffre et sauvegardes", { exact: true }).first().click();
  await page.getByLabel("Sauvegarde automatique").check();
  const n = page.getByLabel("Fréquence des sauvegardes");
  const unit = page.getByLabel("Unité de la fréquence");
  await unit.selectOption("jours");
  // L'unité choisie reste en place pendant la saisie, même si 7 jours font une semaine.
  await n.fill("7");
  await expect(unit).toHaveValue("jours");
  await n.fill("2");
  await unit.selectOption("semaines");
  await expect(n).toHaveValue("2");
  await unit.selectOption("mois");
  await expect(n).toHaveValue("2");
  // Réglage relu à la réouverture des paramètres.
  await page.getByText("Web clipper", { exact: true }).first().click();
  await page.getByText("Coffre et sauvegardes", { exact: true }).first().click();
  await expect(unit).toHaveValue("mois");
  await expect(n).toHaveValue("2");
});

test("Tâches : l'interrupteur ajoute les cases des pages, et le choix est retenu", async ({ page }) => {
  await openApp(page, { pages: 2, checkboxes: [{ pageId: "p1", title: "App Carnet", icon: null, index: 0, text: "Relire la page", checked: false }] });
  const openTasks = () => page.locator(".sidebar-actions").getByText("Tâches", { exact: true }).click();
  await openTasks();
  const toggle = page.getByRole("switch", { name: "Avec les cases de mes pages" });
  const todo = page.locator(".segmented button").first();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText("Rien à faire pour l'instant.")).toBeVisible();
  await expect(page.getByText("Relire la page")).toBeHidden();
  await toggle.click();
  await expect(page.getByText("Relire la page")).toBeVisible();
  await expect(todo).toContainText("1");
  await expect(page.getByText("Rien à faire pour l'instant.")).toBeHidden();
  await page.reload();
  await openTasks();
  await expect(toggle).toBeChecked();
  await expect(page.getByText("Relire la page")).toBeVisible();
  await toggle.click();
  await expect(page.getByText("Relire la page")).toBeHidden();
  await expect(todo).toContainText("0");
});
