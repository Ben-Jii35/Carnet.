import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

async function audit(page: Page, name: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const summary = bad.map((v) => `${v.id} (${v.impact}) ×${v.nodes.length} : ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, `${name} :\n${summary.join("\n")}`).toEqual([]);
}

test.describe("accessibilité (axe, WCAG 2.1 AA)", () => {
  test("accueil", async ({ page }) => {
    await openApp(page, { pages: 30 });
    await audit(page, "accueil");
  });
  test("page ouverte", async ({ page }) => {
    await openApp(page, { pages: 30 });
    await page.locator(".sidebar").getByText("Page 0", { exact: true }).click();
    await page.locator(".ProseMirror").waitFor();
    await audit(page, "page");
  });
  test("kanban", async ({ page }) => {
    await openApp(page);
    await page.getByTitle("Modèles et import").click();
    await page.getByRole("menuitem", { name: "Base de données" }).click();
    await page.getByTitle("Ajouter une vue").click();
    await page.getByRole("menuitem", { name: "Vue Kanban" }).click();
    await page.locator(".board").waitFor();
    await audit(page, "kanban");
  });
  test("palette", async ({ page }) => {
    await openApp(page, { pages: 30 });
    await page.keyboard.press("Control+k");
    await page.keyboard.type("page");
    await audit(page, "palette");
  });
  test("paramètres", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("Control+,");
    await page.locator(".settings, [class*='settings']").first().waitFor();
    await audit(page, "paramètres");
  });
  test("raccourcis clavier", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("Control+/");
    await page.locator("[data-shortcut=tasks] .shortcut-key").click();
    await page.keyboard.press("Control+n");
    await page.getByRole("alert").waitFor();
    await audit(page, "raccourcis");
  });
  for (const view of ["Tâches", "Calendrier", "Graphe"]) {
    test(view, async ({ page }) => {
      await openApp(page, { pages: 30 });
      await page.locator(".sidebar-actions").getByText(view, { exact: true }).click();
      await page.waitForTimeout(300);
      await audit(page, view);
    });
  }
  test("fenêtre Importer", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("Control+k");
    await page.keyboard.type("Importer depuis");
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: "Importer" }).waitFor();
    await audit(page, "importer");
  });
  test("thème sombre", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await openApp(page, { pages: 30 });
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
    await audit(page, "sombre");
  });
});
