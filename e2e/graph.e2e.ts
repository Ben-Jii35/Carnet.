import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test("graphe : l'icône au trait et sa couleur sont devant le titre", async ({ page }) => {
  await openApp(page, { pages: 5, icons: { "Page 0": "icon:star:#d64545", "Page 1": "icon:home", "Page 2": "📚" } });
  await page.locator(".sidebar").getByRole("button", { name: "Graphe", exact: true }).click();
  await expect(page.locator(".graph-node")).toHaveCount(5);
  const node = (title: string) => page.locator(".graph-node").filter({ has: page.locator("title", { hasText: title }) });

  await expect(node("Page 0").locator(".graph-icon")).toHaveAttribute("style", /#d64545/);
  await expect(node("Page 1").locator(".graph-icon svg")).toBeVisible();
  await expect(node("Page 2").locator("text")).toHaveText("📚 Page 2");
  await expect(page.locator(".graph-icon")).toHaveCount(2);

  // L'icône touche le début du titre sans le recouvrir.
  const gap = await node("Page 0").evaluate((n) => n.querySelector("text")!.getBoundingClientRect().left - n.querySelector(".graph-icon svg")!.getBoundingClientRect().right);
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThan(10);
});
