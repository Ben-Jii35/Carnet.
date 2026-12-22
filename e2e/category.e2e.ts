import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const cat = { id: "propulse", name: "Propulse", color: "#d9730d", pages: 2, tasks: 0, events: 2 };
const calendar = { id: "perso", name: "Perso", color: "#2f7fc1", source: "local", url: null, visible: true, refreshedAt: null, readOnly: false, eventCount: 2 };
const event = (id: string, title: string, start: string) => ({ id, calendarId: "perso", uid: id, recurrenceId: "", title, description: "", location: "", start, end: null, allDay: true, rrule: null, exdates: [], pageId: null });

async function openCategory(page: Page) {
  await openApp(page, {
    pages: 10,
    categories: [cat],
    calendars: [calendar],
    events: [event("futur", "Lancement", "2099-03-14"), event("vieux", "Réunion passée", "2020-01-10")],
    assign: { page: { "Page 0": ["propulse"], "Page 1": ["propulse"] }, event: { futur: ["propulse"], vieux: ["propulse"] } },
  });
  await page.locator(".sidebar").getByText("Propulse", { exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Propulse" }).waitFor();
}

test("catégorie : pages, tâches et événements", async ({ page }) => {
  await openCategory(page);
  await expect(page.locator(".cat-page-card:not(.new)")).toHaveCount(2);
  await expect(page.locator(".cat-event")).toHaveCount(1);
  await page.getByRole("button", { name: "Passés (1)" }).click();
  await expect(page.locator(".cat-event")).toHaveCount(2);

  await page.locator(".cat-page .quick-input").fill("Préparer la démo");
  await page.keyboard.press("Enter");
  const row = page.locator(".cat-page .task-row", { hasText: "Préparer la démo" });
  await expect(row).toBeVisible();
  await row.getByRole("checkbox").click();
  await expect(row).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Terminées (1)" })).toBeVisible();
});

test("catégorie : un nouvel événement ou une nouvelle page y est rangé", async ({ page }) => {
  await openCategory(page);
  await page.getByRole("button", { name: "Nouvel événement" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("Titre").fill("Point équipe");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator(".cat-event", { hasText: "Point équipe" })).toBeVisible();

  await page.locator(".cat-page-card.new").click();
  await page.locator(".ProseMirror").waitFor();
  await page.locator(".sidebar").getByText("Propulse", { exact: true }).click();
  await expect(page.locator(".cat-page-card:not(.new)")).toHaveCount(3);
});

for (const theme of ["light", "dark"] as const)
  test(`catégorie : accessibilité (${theme})`, async ({ page }) => {
    await openCategory(page);
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
