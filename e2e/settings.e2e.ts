import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

for (const width of [1280, 800]) {
  test(`Paramètres : libellés sur une ligne et rien hors des cartes (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await openApp(page, { prefs: { spellLangs: ["fr"] } });
    await page.keyboard.press("Control+,");
    for (const section of ["Général", "Accueil", "Rappels", "Coffre et sauvegardes"]) {
      await page.locator(".settings-nav").getByRole("button", { name: section, exact: true }).click();
      await expect(page.locator(".settings-head h2")).toContainText(section);
      const labels = page.locator(".settings-content .form-grid > label");
      await expect(labels.first()).toBeVisible();
      for (const label of await labels.all()) expect((await label.boundingBox())!.height).toBeLessThan(26);
      for (const select of await page.locator(".settings-content .form-grid > select").all()) expect((await select.boundingBox())!.width).toBeGreaterThan(150);
      const overflowing = await page.locator(".settings-content .card").evaluateAll((cards) =>
        cards.flatMap((c) => [...c.querySelectorAll("button, select, input")].filter((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right).map((e) => e.textContent)),
      );
      expect(overflowing).toEqual([]);
    }
  });
}

test("Paramètres : les champs des sauvegardes et de la corbeille ont les mêmes bords", async ({ page }) => {
  await openApp(page);
  // Police large, celle de beaucoup de systèmes Linux : le libellé le plus long ne doit pas décaler sa carte.
  await page.addStyleTag({ content: '* { font-family: "DejaVu Sans", sans-serif !important; }' });
  await page.keyboard.press("Control+,");
  await page.locator(".settings-nav").getByRole("button", { name: "Coffre et sauvegardes", exact: true }).click();
  const trash = (await page.getByLabel("Vider automatiquement").boundingBox())!;
  const every = (await page.getByLabel("Fréquence des sauvegardes").boundingBox())!;
  const unit = (await page.getByLabel("Unité de la fréquence").boundingBox())!;
  const keep = (await page.getByLabel("Conserver les").boundingBox())!;
  expect(every.x).toBeCloseTo(trash.x, 0);
  expect(keep.x).toBeCloseTo(trash.x, 0);
  expect(unit.x + unit.width).toBeCloseTo(trash.x + trash.width, 0);
});
