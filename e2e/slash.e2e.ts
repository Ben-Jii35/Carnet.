import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

async function openMenu(page: Page) {
  await openApp(page);
  await page.keyboard.press("Control+n");
  await page.locator(".page-title").first().fill("Essai");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toBeFocused();
  await page.keyboard.type("/");
  await page.locator(".slash-menu").waitFor();
}

test("menu / : l'aperçu suit le clavier, la souris et la recherche", async ({ page }) => {
  await openMenu(page);
  const preview = page.locator(".slash-preview");
  await expect(preview).toHaveAttribute("data-preview", "text");
  await page.keyboard.press("ArrowDown");
  await expect(preview.locator("h1")).toBeVisible();
  await page.locator(".slash-item", { hasText: "Titre 3" }).hover();
  await expect(preview.locator("h3")).toBeVisible();
  await page.keyboard.type("tableau");
  await expect(preview.locator("table")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(preview).toHaveCount(0);
  await expect(page.locator(".ProseMirror table")).toBeVisible();
});

test("menu / : chaque bloc a un aperçu qui tient dans son cadre", async ({ page }) => {
  await openMenu(page);
  const n = await page.locator(".slash-item").count();
  expect(n).toBe(23);
  for (let i = 0; i < n; i++) {
    const box = await page.locator(".slash-preview").evaluate((el) => ({
      id: el.getAttribute("data-preview"),
      empty: !el.childElementCount,
      over: el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth,
    }));
    expect(box, box.id ?? "").toMatchObject({ empty: false, over: false });
    await page.keyboard.press("ArrowDown");
  }
});

test("menu / : crée une sous-page", async ({ page }) => {
  await openMenu(page);
  await page.keyboard.type("sous");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Nouvelle sous-page" });
  await dialog.getByRole("textbox").fill("Enfant");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror .page-link")).toContainText("Enfant");
});

test("menu / : reste dans la fenêtre, au-dessus du curseur en bas de page", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 620 });
  await openMenu(page);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Backspace");
  for (let i = 0; i < 14; i++) await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const popup = page.locator(".slash-popup");
  await expect(popup).toHaveClass(/up/);
  for (const q of ["", "tableau"]) {
    await page.keyboard.type(q);
    await expect
      .poll(() => popup.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      }))
      .toBe(true);
  }
});

for (const theme of ["light", "dark"] as const)
  test(`menu / : accessibilité (${theme})`, async ({ page }) => {
    await openMenu(page);
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    const r = await new AxeBuilder({ page }).include(".slash-popup").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
