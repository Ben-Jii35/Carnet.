import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const cal = { id: "c", name: "Perso", color: "#3b72c4", visible: true, source: "local", readOnly: false, eventCount: 1 };
const event = (patch: object) => ({ id: "e", uid: "e", recurrenceId: "", exdates: [], calendarId: "c", title: "Yoga", description: "", location: "", start: "2026-12-01T10:00:00", end: "2026-12-01T11:00:00", allDay: false, rrule: "FREQ=WEEKLY", pageId: null, ...patch });

async function openCalendar(page: Page, events: object[], key: string) {
  await page.clock.setFixedTime(new Date("2026-12-22T09:00:00"));
  await openApp(page, { calendars: [cal], events });
  await page.locator(".sidebar").getByRole("button", { name: "Calendrier" }).click();
  await expect(page.locator(".cal-title")).toHaveText("décembre 2026");
  await page.keyboard.press(key);
}

test("événement répété : une seule date change, et s'annule", async ({ page }) => {
  await openCalendar(page, [event({})], "m");
  const chips = page.locator(".cal-chip", { hasText: "Yoga" });
  await expect(chips).toHaveCount(6);
  await page.locator(".cal-cell", { hasText: /^22/ }).locator(".cal-chip").click();
  const dialog = page.locator(".modal");
  await expect(dialog.locator("#ev-start")).toHaveValue("2026-12-22");
  await expect(dialog.getByRole("button", { name: "Seulement cette date" })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "test-results/serie.png" });
  // La série montre sa première date, puis on revient à celle ouverte.
  await dialog.getByRole("button", { name: "Toute la série" }).click();
  await expect(dialog.locator("#ev-start")).toHaveValue("2026-12-01");
  await expect(dialog.locator("#ev-repeat")).toBeVisible();
  await dialog.getByRole("button", { name: "Seulement cette date" }).click();
  await dialog.getByPlaceholder("Titre").fill("Yoga spécial");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator(".cal-chip", { hasText: "Yoga spécial" })).toHaveCount(1);
  await expect(chips).toHaveCount(6);
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".cal-chip", { hasText: "Yoga spécial" })).toHaveCount(0);
  await expect(chips).toHaveCount(6);
});

test("calendrier : la durée change en tirant le bas de l'événement", async ({ page }) => {
  await openCalendar(page, [event({ start: "2026-12-22T10:00:00", end: "2026-12-22T11:00:00", rrule: null })], "s");
  const block = page.locator(".cal-block");
  await expect(block).toContainText("10:00 – 11:00");
  await block.hover();
  const edge = (await block.locator(".cal-resize").boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 4);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 4 + 33, { steps: 4 });
  await expect(block).toContainText("10:00 – 11:45");
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 4 + 66, { steps: 4 });
  await page.mouse.up();
  await expect(block).toContainText("10:00 – 12:30");
  // Relâcher la souris n'ouvre pas l'événement.
  await expect(page.locator(".modal")).toHaveCount(0);
});

test("fenêtre étroite : la barre latérale se replie et revient", async ({ page }) => {
  await openCalendar(page, [event({ title: "Réunion de rentrée" })], "m");
  const layout = page.locator(".layout");
  await expect(layout).not.toHaveClass(/collapsed/);
  await page.setViewportSize({ width: 720, height: 700 });
  await expect(layout).toHaveClass(/collapsed/);
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/etroit.png" });
  const cell = (await page.locator(".cal-cell").first().boundingBox())!;
  expect(cell.width).toBeGreaterThan(90);
  await page.locator(".sidebar-open").click();
  await expect(layout).toHaveClass(/peek/);
  // Cliquer à côté la referme ; le bord gauche la rouvre.
  await page.mouse.click(500, 60);
  await expect(layout).not.toHaveClass(/peek/);
  await page.mouse.move(6, 300, { steps: 3 });
  await expect(layout).toHaveClass(/peek/);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(layout).not.toHaveClass(/collapsed/);
});

test("base : filtre par période, et « au moins un filtre »", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-22T09:00:00"));
  await openApp(page, { rows: 3 });
  await page.locator(".sidebar").getByText("Grosse base").click();
  const rows = page.locator(".db-table .row-open");
  await expect(rows).toHaveCount(3);
  await page.getByRole("button", { name: /^Filtrer/ }).click();
  await page.getByRole("button", { name: "+ Ajouter un filtre" }).click();
  await page.locator(".filter-row input").fill("Ligne 0");
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: "+ Ajouter un filtre" }).click();
  await page.locator(".filter-row input").nth(1).fill("Ligne 2");
  await expect(rows).toHaveCount(0);
  await page.getByLabel("Lignes affichées").selectOption("any");
  await expect(rows).toHaveCount(2);
  const date = page.locator(".filter-row").nth(1);
  await date.locator("select").first().selectOption({ label: "Date" });
  await date.locator("select").nth(1).selectOption("within");
  await expect(date.getByLabel("Période")).toHaveValue("today");
  // Les dates de la base sont en janvier 2026, donc passées.
  await date.getByLabel("Période").selectOption("past");
  await expect(rows).toHaveCount(3);
  await page.screenshot({ path: "test-results/filtres.png" });
});

test("export du coffre : base en CSV, dessin en SVG", async ({ page }) => {
  await openApp(page, { rows: 2, archive: "/tmp/export" });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("nouveau dessin");
  await page.keyboard.press("Enter");
  await expect(page.locator(".excalidraw").first()).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("exporter tout le coffre");
  await page.keyboard.press("Enter");
  await expect(page.locator(".toast", { hasText: /fichiers? exporté/ })).toBeVisible({ timeout: 20_000 });
  const files = await page.evaluate(() => (window as unknown as { __carnetExport: { path: string; content: string }[] }).__carnetExport);
  expect(files.find((f) => f.path.endsWith(".csv"))?.content).toContain("Ligne 1");
  expect(files.find((f) => f.path.endsWith(".svg"))?.content).toContain("<svg");
});
