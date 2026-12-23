import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const columns = (page: Page) => page.locator('.ProseMirror div[data-type="column"]');

async function newPage(page: Page) {
  await openApp(page);
  await page.keyboard.press("Control+n");
  await page.locator(".page-title").first().fill("Colonnes");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toBeFocused();
}

async function twoColumns(page: Page) {
  await newPage(page);
  await page.keyboard.type("/colonnes");
  await page.keyboard.press("Enter");
  await expect(columns(page)).toHaveCount(2);
  await page.keyboard.type("Gauche");
  await columns(page).nth(1).click();
  await page.keyboard.type("Droite");
}

/** Glisse la poignée du bloc `text` jusqu'à un point. */
async function dragBlock(page: Page, text: string, to: { x: number; y: number }) {
  const b = (await page.locator(".ProseMirror p", { hasText: text }).boundingBox())!;
  await page.mouse.move(b.x + 30, b.y + b.height / 2, { steps: 3 });
  const grip = page.locator('.drag-handle:visible .drag-grip[title^="Glisser pour déplacer le bloc"]').last();
  await expect.poll(async () => Math.abs(((await grip.boundingBox())?.x ?? 0) - b.x + 20) < 12).toBe(true);
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + 10, g.y + 10, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(to.x - 12, to.y, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 3 });
}

test("colonnes : créées avec /, côte à côte, gardées après avoir changé de page", async ({ page }) => {
  await twoColumns(page);
  const [a, b] = [(await columns(page).nth(0).boundingBox())!, (await columns(page).nth(1).boundingBox())!];
  expect(b.x).toBeGreaterThan(a.x + a.width);
  expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  // Pas de colonnes dans des colonnes.
  await page.keyboard.press("Enter");
  await page.keyboard.type("/colonnes");
  await expect(page.locator(".slash-menu.empty")).toBeVisible();
  await page.keyboard.press("Escape");
  for (let i = 0; i < 10; i++) await page.keyboard.press("Backspace");
  await page.waitForTimeout(700);
  await page.keyboard.press("Control+n");
  await expect(columns(page)).toHaveCount(0);
  await page.locator(".sidebar").getByText("Colonnes", { exact: true }).first().click();
  await expect(columns(page)).toHaveText(["Gauche", "Droite"]);
});

test("colonnes : redimensionner, égaliser, ajouter, défaire", async ({ page }) => {
  await twoColumns(page);
  const width = async (i: number) => (await columns(page).nth(i).boundingBox())!.width;
  const a = (await columns(page).nth(0).boundingBox())!;
  await page.mouse.move(a.x + a.width + 8, a.y + 8);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width + 128, a.y + 8, { steps: 5 });
  await page.mouse.up();
  expect((await width(0)) - a.width).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Colonnes de même largeur" }).click();
  await expect.poll(async () => Math.abs((await width(0)) - (await width(1)))).toBeLessThan(2);
  await page.getByRole("button", { name: "Ajouter une colonne" }).click();
  await expect(columns(page)).toHaveCount(3);
  await page.keyboard.press("Backspace");
  await expect(columns(page)).toHaveCount(2);
  await columns(page).nth(0).hover();
  await page.getByRole("button", { name: "Remettre les blocs les uns sous les autres" }).click();
  await expect(columns(page)).toHaveCount(0);
  await expect(page.locator(".ProseMirror > p").filter({ hasText: /./ })).toHaveText(["Gauche", "Droite"]);
  await page.keyboard.press("Control+z");
  await expect(columns(page)).toHaveText(["Gauche", "Droite"]);
});

test("colonnes : glisser un bloc à droite d'un autre, puis le ressortir", async ({ page }) => {
  await newPage(page);
  for (const s of ["Alpha", "Bravo", "Charlie"]) {
    await page.keyboard.type(s);
    await page.keyboard.press("Enter");
  }
  const alpha = (await page.locator(".ProseMirror p", { hasText: "Alpha" }).boundingBox())!;
  await dragBlock(page, "Charlie", { x: alpha.x + alpha.width - 20, y: alpha.y + alpha.height / 2 });
  await expect(page.locator(".side-drop-bar")).toBeVisible();
  // Un seul repère à la fois : pas de trait horizontal en plus.
  await expect(page.locator(".prosemirror-dropcursor-block")).toBeHidden();
  await page.mouse.up();
  await expect(columns(page)).toHaveText(["Alpha", "Charlie"]);
  await expect(page.locator(".side-drop-bar")).toHaveCount(0);
  const bravo = (await page.locator(".ProseMirror p", { hasText: "Bravo" }).boundingBox())!;
  await dragBlock(page, "Charlie", { x: bravo.x + 60, y: bravo.y + bravo.height - 3 });
  await page.mouse.up();
  await expect(columns(page)).toHaveCount(0);
  await expect(page.locator(".ProseMirror > p").filter({ hasText: /./ })).toHaveText(["Alpha", "Bravo", "Charlie"]);
});

test("colonnes : empilées sur un écran étroit", async ({ page }) => {
  await twoColumns(page);
  await page.setViewportSize({ width: 560, height: 800 });
  await expect.poll(async () => (await columns(page).nth(1).boundingBox())!.y - (await columns(page).nth(0).boundingBox())!.y).toBeGreaterThan(15);
});

for (const theme of ["light", "dark"] as const)
  test(`colonnes : accessibilité (${theme})`, async ({ page }) => {
    await twoColumns(page);
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await columns(page).nth(0).hover();
    const r = await new AxeBuilder({ page }).include(".columns-block").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  });
