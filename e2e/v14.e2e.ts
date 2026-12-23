import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const cal = { id: "c", name: "Perso", color: "#3b72c4", visible: true, source: "local", readOnly: false, eventCount: 1 };
const event = (patch: object) => ({ id: "e", uid: "e", recurrenceId: "", exdates: [], calendarId: "c", title: "Dentiste", description: "", location: "", start: "2027-02-09T10:00:00", end: "2027-02-09T11:00:00", allDay: false, rrule: null, pageId: null, ...patch });
const NOW = new Date("2026-12-22T09:00:00");

/** Dépose des fichiers sur un élément ; renvoie vrai si Carnet a pris la main (sinon la fenêtre ouvrirait le fichier). */
const drop = (page: Page, selector: string, names: string[]) =>
  page.locator(selector).first().evaluate((el, names) => {
    const data = new DataTransfer();
    for (const n of names) data.items.add(new File(["contenu"], n));
    const { left, top } = el.getBoundingClientRect();
    const send = (type: string) => {
      const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: left + 20, clientY: top + 10 });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    return send("dragover") && send("drop");
  }, names);

test("déposer un fichier : joint à la page, refusé ailleurs", async ({ page }) => {
  await openApp(page, { pages: 1 });
  await page.locator(".sidebar .tree-row").first().click();
  await page.locator(".editor .ProseMirror").waitFor();
  expect(await drop(page, ".editor .ProseMirror p", ["contrat.docx", "notes.txt"])).toBe(true);
  await expect(page.locator(".editor .ProseMirror")).toContainText("contrat.docx");
  await expect(page.locator(".editor .ProseMirror")).toContainText("notes.txt");
  const text = await page.locator(".editor .ProseMirror").innerText();
  expect(text.indexOf("contrat.docx")).toBeLessThan(text.indexOf("notes.txt"));
  expect(await drop(page, ".sidebar", ["photo.png"])).toBe(true);
  expect(page.context().pages()).toHaveLength(1);
});

test("Ctrl K trouve une tâche et un événement, et les ouvre", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await openApp(page, { calendars: [cal], events: [event({})], tasks: [{ title: "Rappeler le dentiste", due: "2026-12-24" }, { title: "Vieille facture", done: true, notes: "du dentiste" }] });
  const search = async (label: string) => {
    await page.keyboard.press("Control+k");
    await page.locator(".palette-input").fill("dentiste");
    await page.locator(".palette .hit", { hasText: label }).first().click();
  };
  await search("Rappeler le dentiste");
  await expect(page.locator(".task-detail .input.big")).toHaveValue("Rappeler le dentiste");
  await search("Vieille facture");
  await expect(page.locator(".task-detail .input.big")).toHaveValue("Vieille facture");
  await expect(page.locator(".task-row.selected")).toHaveCount(1);
  await page.keyboard.press("Control+k");
  await page.locator(".palette-input").fill("dentiste");
  await expect(page.locator(".palette .hit", { hasText: "9 fév" })).toBeVisible();
  await page.screenshot({ path: "test-results/palette-agenda.png" });
  await page.locator(".palette .hit", { hasText: "9 fév" }).click();
  await expect(page.locator(".event-form .input.big")).toHaveValue("Dentiste");
  await expect(page.locator(".cal-title")).toHaveText("février 2027");
});

test("une base se duplique et sert de modèle, avec ses fiches", async ({ page }) => {
  await openApp(page, { rows: 3 });
  const tree = page.locator(".sidebar .tree-row");
  await tree.filter({ hasText: "Grosse base" }).click();
  const menu = async (label: string) => {
    await page.getByTitle("Options de la page").click();
    await page.locator(".menu").getByText(label, { exact: true }).click();
  };
  await menu("Dupliquer");
  await expect(page.locator(".page-title")).toHaveValue("Grosse base (copie)");
  await expect(page.locator(".page")).toContainText("Prix");
  await menu("Mettre à la corbeille");
  await expect(tree.filter({ hasText: "(copie)" })).toHaveCount(0);

  await tree.filter({ hasText: "Grosse base" }).click();
  await menu("Utiliser comme modèle");
  await page.keyboard.press("Control+k");
  await page.locator(".palette-input").fill("Nouvelle page : Grosse");
  await page.locator(".palette .hit", { hasText: "Nouvelle page : Grosse base" }).click();
  await expect(page.locator(".page")).toContainText("Prix");
  await expect(page.locator(".badge", { hasText: "Modèle" })).toHaveCount(0);
});

test("événement : répétition sur mesure, dernier jour et catégorie dès la création", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await openApp(page, { calendars: [cal], categories: [{ id: "k", name: "Santé", color: "#c0392b", icon: null, pages: 0, tasks: 0, events: 0 }] });
  await page.locator(".sidebar").getByRole("button", { name: "Calendrier" }).click();
  await page.locator(".cal-toolbar").getByRole("button", { name: "Événement" }).click();
  const form = page.locator(".event-form");
  await form.getByPlaceholder("Titre").fill("Kiné");
  await form.locator("#ev-repeat").selectOption("custom");
  await expect(form.getByRole("button", { name: "mar." })).toHaveAttribute("aria-pressed", "true");
  await form.getByRole("button", { name: "jeu." }).click();
  await form.getByLabel("Intervalle").fill("2");
  await form.getByLabel("Jusqu'au").fill("2027-03-31");
  await form.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(form).toBeVisible();
  await page.locator(".cat-option", { hasText: "Santé" }).getByRole("checkbox").check();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: "test-results/repetition.png" });
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(form).toHaveCount(0);
  const agenda = await page.evaluate(() => (window as unknown as { __carnetAgenda: { events: { id: string; rrule: string }[]; assign: { event: Record<string, string[]> } } }).__carnetAgenda);
  expect(agenda.events[0].rrule).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270331T235959");
  expect(agenda.assign.event[agenda.events[0].id]).toEqual(["k"]);
});

test("semaine : la première heure affichée est entière", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await openApp(page, { calendars: [cal] });
  await page.locator(".sidebar").getByRole("button", { name: "Calendrier" }).click();
  await page.locator(".cal-title").waitFor();
  await page.keyboard.press("s");
  const hour = (await page.locator(".cal-hour-label", { hasText: "07:00" }).boundingBox())!;
  const area = (await page.locator(".cal-week-scroll").boundingBox())!;
  expect(hour.y).toBeGreaterThanOrEqual(area.y);
});

test("tâche : la répétition sur mesure tient dans le panneau", async ({ page }) => {
  await openApp(page, { tasks: [{ title: "Arroser", due: "2027-01-05" }] });
  await page.locator(".sidebar").getByRole("button", { name: "Tâches" }).click();
  await page.locator(".task-row").click();
  const panel = page.locator(".task-detail");
  await panel.locator("#task-repeat").selectOption("custom");
  await panel.getByLabel("Intervalle").fill("3");
  const edge = (await panel.boundingBox())!;
  for (const el of await panel.locator(".repeat-field input, .repeat-field select, .repeat-field button").all()) {
    const b = (await el.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(edge.x + edge.width);
  }
  await page.screenshot({ path: "test-results/tache-repetee.png" });
});
