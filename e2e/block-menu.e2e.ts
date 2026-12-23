import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const blocks = (page: Page) => page.locator(".ProseMirror > *").filter({ hasText: /./ });
const menu = (page: Page) => page.locator(".menu:has(.block-kinds)");

async function write(page: Page, ...lines: string[]) {
  await openApp(page);
  await page.keyboard.press("Control+n");
  await page.locator(".page-title").first().fill("Blocs");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toBeFocused();
  for (const [i, l] of lines.entries()) {
    if (i) await page.keyboard.press("Enter");
    await page.keyboard.type(l);
  }
}

/** Survole le bloc `text` et rend sa poignée. */
async function grip(page: Page, text: string) {
  const b = (await page.locator(".ProseMirror p, .ProseMirror h1, .ProseMirror h2", { hasText: text }).first().boundingBox())!;
  await page.mouse.move(b.x + 30, b.y + b.height / 2, { steps: 3 });
  const g = page.locator('.drag-handle:visible .drag-grip[title^="Glisser pour déplacer le bloc"]').last();
  await expect.poll(async () => Math.abs(((await g.boundingBox())?.y ?? -99) - b.y) < 16).toBe(true);
  return g;
}

test("poignée : le clic droit ouvre un menu qui supprime le bloc, Ctrl Z le ramène", async ({ page }) => {
  await write(page, "Alpha", "Bravo", "Charlie");
  await (await grip(page, "Bravo")).click({ button: "right" });
  await expect(page.locator(".block-target")).toHaveText(["Bravo"]);
  await page.getByRole("menuitem", { name: "Supprimer" }).click();
  await expect(blocks(page)).toHaveText(["Alpha", "Charlie"]);
  await expect(page.locator(".block-target")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(blocks(page)).toHaveText(["Alpha", "Bravo", "Charlie"]);
});

test("poignée : le clic ouvre et ferme le menu ; transformer, dupliquer, monter, ajouter une ligne", async ({ page }) => {
  await write(page, "Alpha", "Bravo");
  await (await grip(page, "Bravo")).click();
  await expect(menu(page)).toBeVisible();
  await (await grip(page, "Bravo")).click();
  await expect(menu(page)).toHaveCount(0);

  await (await grip(page, "Bravo")).click();
  await page.getByRole("menuitemradio", { name: "Titre 2" }).click();
  await expect(page.locator(".ProseMirror h2")).toHaveText("Bravo");
  await (await grip(page, "Bravo")).click();
  await expect(page.getByRole("menuitemradio", { name: "Titre 2" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("menuitem", { name: "Monter" }).click();
  await expect(blocks(page)).toHaveText(["Bravo", "Alpha"]);
  await (await grip(page, "Alpha")).click();
  await page.getByRole("menuitem", { name: "Dupliquer" }).click();
  await expect(blocks(page)).toHaveText(["Bravo", "Alpha", "Alpha"]);
  await (await grip(page, "Bravo")).click();
  await page.getByRole("menuitem", { name: "Ajouter une ligne en dessous" }).click();
  await page.keyboard.type("Nouveau");
  await expect(blocks(page)).toHaveText(["Bravo", "Nouveau", "Alpha", "Alpha"]);
});

test("poignée : agit sur tous les blocs sélectionnés, et sur une liste entière", async ({ page }) => {
  await write(page, "Alpha", "Bravo", "Charlie");
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Shift+Home");
  await (await grip(page, "Bravo")).click({ button: "right" });
  await page.getByRole("menuitemradio", { name: "Cases à cocher" }).click();
  await expect(page.locator('.ProseMirror ul[data-type="taskList"] > li p')).toHaveText(["Bravo", "Charlie"]);
  await (await grip(page, "Bravo")).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Supprimer la liste" }).click();
  await expect(blocks(page)).toHaveText(["Alpha"]);
});

test("poignée : copier puis coller, déplacer dans une sous-page", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await write(page, "Alpha", "Bravo", "");
  await (await grip(page, "Alpha")).click();
  await page.getByRole("menuitem", { name: "Copier" }).click();
  await expect(page.locator(".toasts")).toContainText("Copié");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Alpha");
  await page.locator(".ProseMirror > p").last().click();
  await page.keyboard.press("Control+v");
  await expect(blocks(page)).toHaveText(["Alpha", "Bravo", "Alpha"]);
  await (await grip(page, "Bravo")).click();
  await page.getByRole("menuitem", { name: "Déplacer dans une nouvelle sous-page" }).click();
  await expect(page.locator(".ProseMirror > p").nth(1).locator("[data-type='pageLink'], .page-link")).toContainText("Bravo");
  await expect(page.locator(".toasts")).toContainText("Bloc déplacé dans « Bravo »");
});

test("poignée : dans une colonne, seul le bloc survolé est supprimé", async ({ page }) => {
  await write(page, "/colonnes");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Un");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Deux");
  await (await grip(page, "Deux")).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Supprimer" }).click();
  await expect(page.locator('.ProseMirror div[data-type="column"]')).toHaveCount(2);
  await expect(page.locator('.ProseMirror div[data-type="column"]').first()).toHaveText("Un");
});

for (const theme of ["light", "dark"] as const)
  test(`poignée : lisible et accessible (${theme})`, async ({ page }) => {
    await write(page, "Alpha", "Bravo");
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    const g = await grip(page, "Bravo");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/poignee-${theme}.png` });
    // Contraste des points avec le fond : 3:1 au moins, sans transparence.
    const ratio = await g.evaluate((el) => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const lum = (color: string) => {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [a, b] = [lum(getComputedStyle(el).color), lum(getComputedStyle(document.body).backgroundColor)].sort((x, y) => y - x);
      return getComputedStyle(el).opacity === "1" ? (a + 0.05) / (b + 0.05) : 0;
    });
    expect(ratio).toBeGreaterThan(3);
    await g.click();
    await expect(menu(page)).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-${theme}.png` });
    const r = await new AxeBuilder({ page }).include(".menu").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  });

test("poignée : sur une base de données, dupliquer, monter et retirer en gardant la base", async ({ page }) => {
  await openApp(page, { rows: 4 });
  await page.keyboard.press("Control+n");
  await page.locator(".page-title").first().fill("Suivi");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toBeFocused();
  await page.keyboard.type("Intro");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/base");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Quelle base afficher ?")).toBeFocused();
  await page.keyboard.type("grosse");
  await page.keyboard.press("Enter");
  const block = page.locator(".db-block");
  await expect(block.locator(".db-table tbody tr")).toHaveCount(4);
  const openMenu = async () => {
    const b = (await block.first().boundingBox())!;
    await page.mouse.move(b.x + 200, b.y + 60, { steps: 3 });
    const g = page.locator(".drag-handle:visible .drag-grip").first();
    await expect.poll(async () => Math.abs(((await g.boundingBox())?.y ?? -99) - b.y) < 16).toBe(true);
    await g.click({ button: "right" });
  };
  await openMenu();
  // Une base ne se transforme pas en texte.
  await expect(page.locator(".block-kinds")).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/base.png` });
  await page.getByRole("menuitem", { name: "Dupliquer" }).click();
  await expect(block).toHaveCount(2);
  await openMenu();
  await page.getByRole("menuitem", { name: "Monter" }).click();
  await expect(page.locator(".ProseMirror > *").first()).toHaveClass(/databaseBlock/);
  await openMenu();
  await page.getByRole("menuitem", { name: "Retirer de la page (la base est gardée)" }).click();
  await expect(block).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(block).toHaveCount(2);
  await expect(page.locator(".sidebar").getByText("Grosse base")).toBeVisible();
});
