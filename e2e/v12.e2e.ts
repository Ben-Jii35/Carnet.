import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const calls = (page: Page, cmd: string) => page.evaluate((c) => (window as unknown as { __carnetCalls: string[] }).__carnetCalls.filter((x) => x === c).length, cmd);
const pad = (n: number) => String(n).padStart(2, "0");
const local = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

test("calendrier : vue Jour, et suppression annulée", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-22T09:00:00"));
  const cal = { id: "c", name: "Perso", color: "#3b72c4", visible: true, source: "local", readOnly: false, eventCount: 1 };
  const event = { id: "e", uid: "e", recurrenceId: "", exdates: [], calendarId: "c", title: "Dentiste", description: "", location: "", start: "2026-12-22T10:00:00", end: "2026-12-22T11:00:00", allDay: false, rrule: null, pageId: null };
  await openApp(page, { calendars: [cal], events: [event] });
  await page.locator(".sidebar").getByRole("button", { name: "Calendrier" }).click();
  await expect(page.locator(".cal-title")).toHaveText("décembre 2026");
  await page.keyboard.press("j");
  await expect(page.locator(".cal-title")).toHaveText("mardi 22 décembre 2026");
  await expect(page.locator(".cal-day-col")).toHaveCount(1);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".cal-block")).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await page.screenshot({ path: "test-results/calendrier-jour.png" });
  await page.locator(".cal-block").click();
  await page.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.locator(".cal-block")).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".cal-block")).toContainText("Dentiste");
  // Un jour de la semaine s'ouvre d'un clic.
  await page.keyboard.press("s");
  await expect(page.locator(".cal-day-col")).toHaveCount(7);
  await page.locator(".cal-week-day button").nth(3).click();
  await expect(page.locator(".cal-title")).toHaveText("jeudi 24 décembre 2026");
});

test("carte mentale : l'idée centrale est au milieu", async ({ page }) => {
  await openApp(page, { pages: 1 });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("nouvelle carte mentale");
  await page.keyboard.press("Enter");
  const node = page.locator(".mm-node").first();
  await expect(node).toBeVisible();
  const middle = async () => {
    const [n, z] = [(await node.boundingBox())!, (await page.locator(".mindmap").boundingBox())!];
    return Math.max(Math.abs(n.x + n.width / 2 - z.x - z.width / 2), Math.abs(n.y + n.height / 2 - z.y - z.height / 2));
  };
  await expect.poll(middle).toBeLessThan(6);
});

test("tâche : l'année de l'échéance se lit en entier", async ({ page }) => {
  await openApp(page, { tasks: [{ title: "Impôts", due: "2026-12-22T14:00:00" }] });
  await page.locator(".sidebar").getByRole("button", { name: "Tâches" }).click();
  await page.getByText("Impôts").first().click();
  const date = page.locator("#task-date");
  expect((await date.boundingBox())!.width).toBeGreaterThanOrEqual(125);
  await page.screenshot({ path: "test-results/tache.png" });
});

test("rappel tombé pendant que Carnet était fermé", async ({ page }) => {
  const due = new Date(Date.now() - 3 * 3600_000);
  await page.addInitScript(([t]) => localStorage.setItem("carnet.remindersAt.vault-e2e", t), [String(Date.now() - 86_400_000)]);
  await openApp(page, { tasks: [{ title: "Arroser", due: `${local(due)}T${pad(due.getHours())}:${pad(due.getMinutes())}:00` }, { title: "Trop vieux", due: "2020-01-01T10:00:00" }] });
  await expect(page.locator(".toast", { hasText: "Arroser" })).toContainText("Rappel manqué");
  await expect(page.locator(".toast", { hasText: "Trop vieux" })).toHaveCount(0);
});

test("grande base : peu de lignes dans la page, tout reste accessible", async ({ page }) => {
  await openApp(page, { rows: 5000 });
  const t0 = Date.now();
  await page.locator(".sidebar").getByText("Grosse base").click();
  await expect(page.locator(".row-open").nth(5)).toBeVisible();
  const open = Date.now() - t0;
  expect(await page.locator(".db-table .row-check").count()).toBeLessThan(400);
  await expect(page.locator(".db-table tfoot")).toContainText("5000 lignes");

  // Largeurs et hauteur ne bougent pas en défilant.
  const size = () => page.evaluate(() => [...document.querySelectorAll(".db-table th")].map((h) => Math.round(h.getBoundingClientRect().width)).join());
  const widths = await size();
  await page.locator(".main").evaluate((el) => (el.scrollTop = 700 * 35));
  await expect(page.getByText("Saint-Remy-en-Bouzemont-Saint-Genest").last()).toBeVisible();
  expect(await size()).toBe(widths);
  await page.screenshot({ path: "test-results/grosse-base.png" });
  await page.locator(".main").evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(page.getByRole("button", { name: "Ligne 4999" })).toBeVisible();

  const t1 = Date.now();
  await page.locator(".main").evaluate((el) => (el.scrollTop = 0));
  const search = page.locator(".database input[type=search], .database .db-search input").first();
  await search.fill("Ligne 4321");
  await expect(page.locator(".db-table tfoot")).toContainText("1 ligne");
  console.log(`grande base : ouverture ${open} ms · recherche ${Date.now() - t1} ms`);
  expect(open).toBeLessThan(4000);
  expect(Date.now() - t1).toBeLessThan(3000);
  await search.fill("");

  // Le tableau suit la recherche avec un léger retard : on attend qu'il soit de nouveau complet.
  await expect(page.locator(".db-table tfoot")).toContainText("5000 lignes");

  // Tout cocher vaut pour les lignes hors de l'écran.
  await page.getByLabel("Tout sélectionner").check();
  await expect(page.locator(".selection-bar")).toContainText("5000");
  await page.getByRole("button", { name: "list", exact: true }).click();
  await expect(page.locator(".db-list-row")).toHaveCount(120);
  await page.locator(".main").evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(page.locator(".db-list-row").nth(200)).toBeAttached();
});

test("recherche : filtres par type, catégorie et date", async ({ page }) => {
  const cat = { id: "k", name: "Jardinage", color: "#3f8a3a", pages: 1, tasks: 0, events: 0 };
  await openApp(page, { pages: 3, rows: 2, categories: [cat], assign: { page: { "Page 1": ["k"] } } });
  await page.keyboard.press("Control+k");
  await page.getByRole("button", { name: "Filtrer par type, catégorie ou date" }).click();
  await page.getByLabel("Catégorie", { exact: true }).selectOption("Jardinage");
  await expect(page.locator(".palette .hit")).toHaveText(["Page 1"]);
  await page.getByLabel("Type de page").selectOption("Bases de données");
  await expect(page.locator(".palette")).toContainText("Aucun résultat");
  await page.getByRole("button", { name: "Effacer les filtres" }).click();
  await page.getByLabel("Type de page").selectOption("Bases de données");
  await expect(page.locator(".palette .hit")).toHaveText(["Grosse base"]);
  await page.getByLabel("Date de modification").selectOption("Cette année");
  await page.screenshot({ path: "test-results/filtres.png" });
  expect((await new AxeBuilder({ page }).include(".palette").analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.getByLabel("Rechercher", { exact: true }).fill("abeilles");
  await expect(page.locator(".palette")).toContainText("Aucun résultat");
});

test("barre latérale : plusieurs pages déplacées puis jetées ensemble", async ({ page }) => {
  await openApp(page, { pages: 31 }); // Page 0, 10, 20, 30 à la racine
  const row = (name: string) => page.locator(".sidebar [role=treeitem]", { has: page.getByText(name, { exact: true }) });
  const roots = () => page.locator(".sidebar [role=treeitem][aria-level='1']");
  await row("Page 10").click({ modifiers: ["Control"] });
  await row("Page 30").click({ modifiers: ["Shift"] });
  await expect(page.locator(".pages-selected")).toContainText("3 pages sélectionnées");
  await page.screenshot({ path: "test-results/pages-selection.png" });
  await page.locator(".pages-selected").getByRole("button", { name: "Déplacer vers…" }).click();
  await page.locator(".modal input").fill("Page 0");
  await page.keyboard.press("Enter");
  await expect(roots()).toHaveCount(1);
  await expect(page.locator(".pages-selected")).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(roots()).toHaveText(["Page 0", "Page 10", "Page 20", "Page 30"]);

  await row("Page 0").click({ modifiers: ["Control"] });
  await row("Page 20").click({ modifiers: ["Control"] });
  await row("Page 20").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mettre à la corbeille" }).or(page.locator(".menu-item", { hasText: "Mettre à la corbeille" })).first().click();
  await expect(roots()).toHaveText(["Page 10", "Page 30"]);
  await page.locator(".toast", { hasText: "2 pages" }).getByRole("button", { name: "Annuler" }).click();
  await expect(roots()).toHaveCount(4);

  // Glisser une page de la sélection emmène les autres.
  await row("Page 20").click({ modifiers: ["Control"] });
  await row("Page 30").click({ modifiers: ["Control"] });
  await row("Page 30").dragTo(row("Page 0"));
  await expect(roots()).toHaveText(["Page 0", "Page 10"]);
  // Un clic simple ouvre la page et ne garde pas de sélection.
  await row("Page 10").click({ modifiers: ["Control"] });
  await page.keyboard.press("Escape");
  await expect(page.locator(".pages-selected")).toHaveCount(0);
});

test("sauvegardes : mot de passe, puis restauration d'une archive venue d'ailleurs", async ({ page }) => {
  await openApp(page, { pages: 1, archive: "/media/usb/ailleurs.carnet" });
  await page.locator(".sidebar").getByRole("button", { name: "Paramètres" }).click();
  await page.locator(".settings-nav").getByText("Coffre et sauvegardes").click();
  const box = page.getByLabel("Protéger les sauvegardes par un mot de passe");
  await box.click();
  const dialog = page.locator(".modal");
  await dialog.getByLabel("Mot de passe", { exact: false }).first().fill("cheval pile agrafe");
  await dialog.getByLabel("Confirmer").fill("cheval pile agraf");
  await expect(dialog.getByRole("button", { name: "Protéger" })).toBeDisabled();
  await dialog.getByLabel(/J'ai compris/).check();
  await dialog.getByRole("button", { name: "Protéger" }).click();
  await expect(dialog).toContainText("ne correspondent pas");
  await page.screenshot({ path: "test-results/sauvegarde-mot-de-passe.png" });
  await dialog.getByLabel("Confirmer").fill("cheval pile agrafe");
  await dialog.getByRole("button", { name: "Protéger" }).click();
  await expect(box).toBeChecked();
  expect(await calls(page, "backup_protect")).toBe(1);

  await page.getByRole("button", { name: "Restaurer depuis un fichier…" }).click();
  const password = page.getByLabel("Mot de passe de cette sauvegarde");
  await password.fill("mauvais");
  await page.locator(".modal").getByRole("button", { name: "Restaurer" }).click();
  await expect(page.locator(".modal")).toContainText("Mot de passe incorrect");
  await password.fill("cheval pile agrafe");
  await page.locator(".modal").getByRole("button", { name: "Restaurer" }).click();
  await expect(page.locator(".toast", { hasText: "Sauvegarde restaurée" })).toBeVisible();
});

test("historique d'un dessin sans texte : aperçu de la version", async ({ page }) => {
  const base = { angle: 0, strokeColor: "#1e1e1e", backgroundColor: "#ffc9c9", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, boundElements: null, updated: 1, link: null, locked: false };
  const shape = { ...base, id: "r", type: "rectangle", x: 0, y: 0, width: 300, height: 160, isDeleted: false };
  await openApp(page, { pages: 1, versions: [{ elements: [shape], appState: {}, files: {} }] });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("nouveau dessin");
  await page.keyboard.press("Enter");
  await expect(page.locator(".excalidraw canvas").first()).toBeVisible();
  await page.locator(".page-topbar").getByRole("button", { name: /Options|Plus|Menu/ }).last().click();
  await page.locator(".menu-item", { hasText: "Historique des versions" }).click();
  await expect(page.locator(".drawing-preview svg")).toBeVisible();
  await expect(page.locator(".history-item")).not.toContainText("mot");
  await page.screenshot({ path: "test-results/historique-dessin.png" });
});
