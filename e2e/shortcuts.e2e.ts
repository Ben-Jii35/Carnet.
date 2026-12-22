import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const open = async (page: Page) => {
  await page.keyboard.press("Control+/");
  await page.locator(".shortcut-list").first().waitFor();
};
const key = (page: Page, id: string) => page.locator(`[data-shortcut=${id}] .shortcut-key`);

test("changer un raccourci : le nouveau marche, l'ancien non, et il est gardé", async ({ page }) => {
  await openApp(page);
  await open(page);
  await key(page, "search").click();
  await page.keyboard.press("Control+Shift+P");
  await expect(key(page, "search")).toHaveText("Ctrl Maj P");
  await expect(page.locator(".sidebar kbd")).toHaveText("Ctrl Maj P");
  await page.keyboard.press("Control+k");
  await expect(page.locator(".palette")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+P");
  await expect(page.locator(".palette")).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("carnet.prefs")!).shortcuts)).toEqual({ search: "Mod+Shift+P" });
});

test("raccourci déjà pris : confirmation, puis retour aux raccourcis par défaut", async ({ page }) => {
  await openApp(page);
  await open(page);
  await key(page, "tasks").click();
  await page.keyboard.press("k");
  await expect(page.getByRole("alert")).toContainText("Ajoute Ctrl ou Alt");
  await page.keyboard.press("Control+n");
  await expect(page.getByRole("alert")).toContainText("Ctrl N sert déjà à « Nouvelle page »");
  await page.getByRole("button", { name: "Remplacer", exact: true }).click();
  await expect(key(page, "newPage")).toHaveText("Aucun");
  await page.keyboard.press("Control+n");
  await expect(page.locator(".settings")).toHaveCount(0);
  await expect(page.locator(".ProseMirror")).toHaveCount(0);
  await open(page);
  await page.getByRole("button", { name: "Rétablir tous les raccourcis" }).click();
  await expect(key(page, "newPage")).toHaveText("Ctrl N");
  await expect(key(page, "tasks")).toHaveText("Aucun");
});

test("Échap annule la saisie, Retour arrière retire le raccourci", async ({ page }) => {
  await openApp(page);
  await open(page);
  await key(page, "graph").click();
  await page.keyboard.press("Escape");
  await expect(key(page, "graph")).toHaveText("Ctrl Maj G");
  await key(page, "graph").click();
  await page.keyboard.press("Backspace");
  await expect(key(page, "graph")).toHaveText("Aucun");
});

test("éditeur : gras déplacé, l'ancien raccourci ne fait plus rien", async ({ page }) => {
  await openApp(page, { prefs: { shortcuts: { bold: "Alt+G", sidebar: "Mod+I" } } });
  await page.keyboard.press("Control+n");
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.press("Control+b");
  await page.keyboard.type("un ");
  await expect(editor.locator("strong, b")).toHaveCount(0);
  await page.keyboard.press("Alt+g");
  await page.keyboard.type("deux");
  await expect(editor.locator("strong")).toHaveText("deux");
  // Un raccourci de l'éditeur donné à l'application : l'éditeur ne l'utilise plus.
  await page.keyboard.press("Control+i");
  await page.keyboard.type(" trois");
  await expect(editor.locator("em, i")).toHaveCount(0);
  await expect(page.locator(".layout.collapsed")).toHaveCount(1);
});

test("éditeur : raccourcis par défaut inchangés", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+n");
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.type("un");
  await page.keyboard.press("Enter");
  await page.keyboard.type("deux");
  await page.keyboard.press("Alt+ArrowUp");
  await expect(editor.locator("p").first()).toHaveText("deux");
  await page.keyboard.press("Control+Shift+D");
  await expect(editor.locator("p").nth(1)).toHaveText("deux");
  await page.keyboard.press("Control+f");
  await expect(page.locator(".find-bar")).toBeVisible();
});
