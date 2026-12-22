import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

async function write(page: Page, text: string) {
  await page.keyboard.press("Control+n");
  await page.locator(".page-title").first().fill("Essai");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toBeFocused();
  await page.keyboard.type(text);
}

test("Paramètres : choisir un dictionnaire puis une deuxième langue", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("Control+,");
  await expect(page.getByLabel("Deuxième langue")).toBeHidden();
  await page.getByLabel("Dictionnaire", { exact: true }).selectOption("fr");
  await page.getByLabel("Deuxième langue").selectOption("en-US");
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("carnet.prefs")!).spellLangs);
  expect(await saved()).toEqual(["fr", "en-US"]);
  // La deuxième langue devient la première : pas de doublon.
  await page.getByLabel("Dictionnaire", { exact: true }).selectOption("en-US");
  expect(await saved()).toEqual(["en-US"]);
  await page.getByLabel("Dictionnaire", { exact: true }).selectOption("");
  expect(await saved()).toEqual([]);
});

test("correcteur : souligner, corriger, ajouter au dictionnaire, retirer", async ({ page }) => {
  await openApp(page, { prefs: { spellLangs: ["fr"] } });
  await write(page, "Mes collones et propiété");
  const errors = page.locator(".ProseMirror .spell-error");
  // Le mot en cours de frappe n'est pas souligné.
  await expect(errors).toHaveText(["collones"]);
  await expect(page.locator(".ProseMirror")).toHaveAttribute("spellcheck", "false");
  await page.keyboard.type(" ici");
  await expect(errors).toHaveText(["collones", "propiété"]);

  await errors.first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "colonnes" }).click();
  await expect(page.locator(".ProseMirror")).toContainText("Mes colonnes et propiété ici");
  await expect(errors).toHaveText(["propiété"]);

  await errors.first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Ajouter « propiété » au dictionnaire" }).click();
  await expect(errors).toHaveCount(0);

  await page.keyboard.press("Control+,");
  await page.getByRole("button", { name: "Retirer « propiété » du dictionnaire" }).click();
  await expect(page.getByText("Mots ajoutés au dictionnaire")).toBeHidden();
});

test("sans dictionnaire choisi, le correcteur du système reste en service", async ({ page }) => {
  await openApp(page);
  await write(page, "Mes collones ici");
  await expect(page.locator(".ProseMirror")).toHaveAttribute("spellcheck", "true");
  await page.waitForTimeout(600);
  await expect(page.locator(".spell-error")).toHaveCount(0);
});

test("le menu des corrections ne cache pas la ligne du mot, même en bas de la fenêtre", async ({ page }) => {
  await openApp(page, { prefs: { spellLangs: ["fr"] } });
  await write(page, "Mes collones ici");
  const error = page.locator(".ProseMirror .spell-error");
  const menu = page.getByRole("menu");
  const check = async (side: "dessous" | "dessus") => {
    await error.click({ button: "right" });
    await expect(menu).toBeVisible();
    const word = (await error.boundingBox())!;
    const box = (await menu.boundingBox())!;
    if (side === "dessous") expect(box.y).toBeGreaterThanOrEqual(word.y + word.height);
    else expect(box.y + box.height).toBeLessThanOrEqual(word.y);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  };
  await check("dessous");
  const { y } = (await error.boundingBox())!;
  await page.setViewportSize({ width: 1280, height: Math.round(y) + 60 });
  await check("dessus");
});
