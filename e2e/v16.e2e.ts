// Carnet 1.6.
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openApp } from "./helpers";

const create = async (page: Page, what: string) => {
  await page.getByTitle("Modèles et import").click();
  await page.getByRole("menuitem", { name: what, exact: true }).click();
};
const cell = (page: Page, row: number, column: number) => page.locator(".db-table tr[data-row]").nth(row).locator("td[data-cell]").nth(column);

/** Colle dans l'élément qui a le clavier, comme depuis un tableur. */
const paste = (page: Page, text: string) =>
  page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData("text/plain", t);
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);

async function addColumn(page: Page, type: string) {
  await page.getByTitle("Ajouter une propriété").click();
  await page.locator(".popover").getByRole("button", { name: type, exact: true }).click();
  await page.keyboard.press("Escape");
}

test("nouvelle ligne nommée sur place, puis tout au clavier", async ({ page }) => {
  await openApp(page);
  await create(page, "Base de données");
  await addColumn(page, "Nombre");
  await page.getByRole("button", { name: "+ Nouvelle ligne" }).click();
  await page.keyboard.type("Pommes");
  await page.keyboard.press("Enter");
  await expect(page.locator(".row-open")).toHaveText(["Pommes"]);
  await expect(page.locator(".modal")).toHaveCount(0);

  // Entrée laisse le clavier sur le nom ; taper dans une cellule la remplit.
  await expect(cell(page, 0, 0)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, 0, 2)).toBeFocused();
  await page.keyboard.type("12");
  await page.keyboard.press("Enter");
  await expect(cell(page, 0, 2)).toHaveText("12");
  await page.keyboard.type("7");
  await page.keyboard.press("Escape");
  await expect(cell(page, 0, 2)).toHaveText("12");
  await expect(cell(page, 0, 2)).toBeFocused();
  await page.keyboard.press("Delete");
  await expect(cell(page, 0, 2)).toHaveText("Vide");
  await page.keyboard.press("Control+z");
  await expect(cell(page, 0, 2)).toHaveText("12");

  // Une liste s'ouvre avec Entrée, et rend le clavier à sa cellule.
  await cell(page, 0, 1).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".popover .picker-input")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(cell(page, 0, 1)).toBeFocused();
});

test("coller des cellules d'Excel remplit, crée les lignes, et s'annule d'un coup", async ({ page }) => {
  await openApp(page);
  await create(page, "Base de données");
  await addColumn(page, "Nombre");
  await page.getByRole("button", { name: "+ Nouvelle ligne" }).click();
  await page.keyboard.type("Ancien");
  await page.keyboard.press("Enter");
  await paste(page, "Pommes\tEn cours\t1 200,5\r\nPoires\tÀ commander\tbeaucoup\r\n");
  await expect(page.locator(".row-open")).toHaveText(["Pommes", "Poires"]);
  await expect(cell(page, 0, 1)).toHaveText("En cours");
  await expect(cell(page, 0, 2)).toHaveText(/1.200,5/);
  await expect(cell(page, 1, 1)).toHaveText("À commander");
  await expect(cell(page, 1, 2)).toHaveText("Vide");
  await expect(page.locator(".toast")).toContainText("5 cellules collées · 1 ignorée");
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".row-open")).toHaveText(["Ancien"]);
  await expect(cell(page, 0, 1)).toHaveText("Vide");
});

test("une nouvelle ligne cachée par un filtre demande encore son nom dans une fenêtre", async ({ page }) => {
  await openApp(page);
  await create(page, "Base de données");
  await page.getByRole("button", { name: "Filtrer" }).click();
  await page.getByRole("button", { name: /Ajouter un filtre/ }).click();
  await page.locator(".filter-row input").fill("zzz");
  await page.keyboard.press("Escape");
  await page.locator(".db-toolbar").getByRole("button", { name: "Nouvelle ligne" }).click();
  await expect(page.locator(".modal input")).toBeFocused();
});

test("dates des bases dans le calendrier : coupées par défaut, puis visibles, à ouvrir d'un clic", async ({ page }) => {
  await openApp(page, { rows: 3 });
  // Les dates de cette base sont en janvier 2026.
  await page.clock.setFixedTime(new Date("2026-01-01T10:00:00"));
  await page.reload();
  await page.locator(".sidebar").getByText("Calendrier", { exact: true }).click();
  await expect(page.locator(".cal-month")).toBeVisible();
  await expect(page.locator(".cal-chip")).toHaveCount(0);
  const toggle = page.getByLabel("Dates de mes bases");
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(page.locator(".cal-chip")).toHaveCount(3);
  await page.getByLabel("Grosse base · Date").uncheck();
  await expect(page.locator(".cal-chip")).toHaveCount(0);
  await page.getByLabel("Grosse base · Date").check();
  await page.locator(".sidebar").getByText("Accueil", { exact: true }).click();
  await expect(page.locator(".home-event")).toHaveCount(3);
  // Ce ne sont pas des événements : le compteur ne les prend pas.
  await expect(page.locator(".home-chips")).toContainText("0 événement");
  await page.locator(".home-event").first().click();
  await expect(page.locator(".page-title")).toHaveValue("Ligne 0");
});

test("lancer Carnet avec l'ordinateur se règle dans les paramètres, coupé par défaut", async ({ page }) => {
  await openApp(page);
  await page.locator(".sidebar").getByText("Paramètres", { exact: true }).click();
  const auto = page.getByLabel("Lancer Carnet au démarrage de l'ordinateur");
  await expect(auto).not.toBeChecked();
  await auto.check();
  await expect(page.getByText("Il attend près de l'horloge", { exact: false })).toBeVisible();
});

/** Réglages de la colonne `name`. */
const settings = (page: Page, name: string) => page.locator(".db-table th").getByRole("button", { name, exact: true }).click();
const addRow = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "+ Nouvelle ligne" }).click();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
};
const nameBase = (page: Page, name: string) => page.locator(".page-title").fill(name);
const openBase = (page: Page, name: string) => page.locator(".sidebar .tree-row", { hasText: name }).click();

test("relation des deux côtés et total : modifier un côté met l'autre à jour", async ({ page }) => {
  await openApp(page);
  await create(page, "Base de données");
  await nameBase(page, "Clients");
  await addRow(page, "Dupré");
  await addRow(page, "Martin");

  await create(page, "Base de données");
  await nameBase(page, "Factures");
  await addColumn(page, "Nombre");
  await addRow(page, "F1");
  await cell(page, 0, 2).focus();
  await page.keyboard.type("120");
  await page.keyboard.press("Enter");
  await page.getByTitle("Ajouter une propriété").click();
  await page.locator(".popover").getByRole("button", { name: "Relation", exact: true }).click();
  await page.getByLabel("Base liée").selectOption({ label: "Clients" });
  await page.getByLabel("Afficher aussi dans « Clients »").check();
  await page.keyboard.press("Escape");
  await cell(page, 0, 3).locator("button").click();
  await page.locator(".picker-row", { hasText: "Dupré" }).click();
  await page.keyboard.press("Escape");

  await openBase(page, "Clients");
  await expect(page.locator(".db-table th").getByRole("button", { name: "Factures", exact: true })).toBeVisible();
  await expect(cell(page, 0, 2)).toHaveText("F1");
  await page.getByTitle("Ajouter une propriété").click();
  await page.locator(".popover").getByRole("button", { name: "Total d'une relation" }).click();
  await expect(cell(page, 0, 3)).toHaveText("1");
  const field = (label: string) => page.locator(".prop-menu .field", { hasText: label }).locator("select");
  await field("Colonne").last().selectOption({ label: "Nombre" });
  await expect(field("Calcul")).toHaveValue("sum");
  await page.keyboard.press("Escape");
  await expect(cell(page, 0, 3)).toHaveText("120");
  await expect(cell(page, 1, 3)).toHaveText("0");

  // Depuis le client : la facture passe chez Martin, et Ctrl Z la rend.
  await cell(page, 1, 2).locator("button").click();
  await page.locator(".picker-row", { hasText: "F1" }).click();
  await page.keyboard.press("Escape");
  await expect(cell(page, 1, 3)).toHaveText("120");
  await openBase(page, "Factures");
  await expect(cell(page, 0, 3)).toHaveText(/Dupré.*Martin/);
  await openBase(page, "Clients");
  await page.locator(".page-topbar").click();
  await page.keyboard.press("Control+z");
  await expect(cell(page, 1, 2)).toHaveText("Vide");

  // La case décochée retire la colonne, pas la relation.
  await openBase(page, "Factures");
  await settings(page, "Relation");
  await page.getByLabel("Afficher aussi dans « Clients »").uncheck();
  await page.keyboard.press("Escape");
  await expect(cell(page, 0, 3)).toHaveText("Dupré");
});

test("modèle de fiche : la flèche n'apparaît qu'avec un modèle, la fiche arrive remplie", async ({ page }) => {
  await openApp(page);
  await create(page, "Base de données");
  await nameBase(page, "Réunions");
  await addRow(page, "Point hebdo");
  await cell(page, 0, 1).locator("button").click();
  await page.locator(".picker-row", { hasText: "En cours" }).click();
  await page.keyboard.press("Escape");
  const arrow = page.getByRole("button", { name: "Nouvelle fiche depuis un modèle" });
  await expect(arrow).toHaveCount(0);
  await cell(page, 0, 0).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Garder comme modèle de fiche" }).click();
  await expect(page.locator(".row-open")).toHaveCount(1);
  await arrow.click();
  await page.locator(".tpl-use").click();
  await expect(page.locator(".naming")).toHaveValue("Point hebdo");
  await page.locator(".naming").fill("Lundi");
  await page.keyboard.press("Enter");
  await expect(page.locator(".row-open")).toHaveText(["Point hebdo", "Lundi"]);
  await expect(cell(page, 1, 1)).toHaveText("En cours");
  // Ce modèle ne sert que dans sa base.
  await page.keyboard.press("Control+k");
  await page.locator(".palette input").first().fill("Nouvelle page : Point");
  await expect(page.locator(".palette .hit", { hasText: "Nouvelle page : Point hebdo" })).toHaveCount(0);
});

test("chronologie : glisser une barre change ses dates, une fiche sans date se pose d'un clic", async ({ page }) => {
  await openApp(page);
  await create(page, "Base de données");
  await addColumn(page, "Date");
  await addRow(page, "Site");
  await addRow(page, "Sans date");
  const today = new Date();
  const iso = (n: number) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  await cell(page, 0, 2).locator(".cell-text").click();
  await page.locator(".cell-input").fill(iso(0));
  await page.keyboard.press("Enter");
  await page.getByTitle("Ajouter une vue").click();
  await page.getByRole("menuitem", { name: "Vue Chronologie" }).click();
  const bar = page.locator(".tl-bar");
  await expect(bar).toHaveCount(1);
  await page.getByLabel("Date de fin").selectOption("+");
  await expect(page.getByLabel("Date de fin")).toContainText("Fin : Fin");
  await page.getByLabel("Échelle").selectOption("day");

  const drag = async (x: number, by: number) => {
    const b = (await bar.first().boundingBox())!;
    await page.mouse.move(b.x + x, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + x + by, b.y + b.height / 2, { steps: 4 });
    await page.mouse.up();
  };
  await drag(18, 72);
  const width = (await bar.first().boundingBox())!.width;
  await drag(width - 3, 36 * 3);
  await expect.poll(async () => (await bar.first().boundingBox())!.width).toBeCloseTo(width + 108, 0);
  // Glisser n'ouvre pas la fiche.
  await expect(page.locator(".timeline")).toBeVisible();
  await page.locator(".tl-track.empty").click({ position: { x: 400, y: 15 } });
  await expect(bar).toHaveCount(2);

  await page.getByRole("button", { name: "Tableau", exact: true }).click();
  const shown = (n: number) => new Date(`${iso(n)}T00:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  await expect(cell(page, 0, 2)).toHaveText(shown(2));
  await expect(cell(page, 0, 3)).toHaveText(shown(5));
});

test("un tableau de page devient une base, et Ctrl Z le rend", async ({ page }) => {
  await openApp(page);
  await page.locator(".sidebar").getByRole("button", { name: "Nouvelle page", exact: true }).click();
  await page.locator(".page-title").fill("Courses");
  await page.locator(".editor .ProseMirror").click();
  await page.keyboard.type("/tableau");
  await page.keyboard.press("Enter");
  for (const text of ["Fruit", "Prix", "", "Pomme", "2", "", "Poire", "3,5"]) {
    if (text) await page.keyboard.type(text);
    await page.keyboard.press("Tab");
  }
  await page.locator(".page-title").click();
  await page.locator(".editor table td").first().hover();
  await page.locator('.drag-handle:visible .drag-grip[title^="Glisser pour déplacer le bloc"]').last().click();
  await page.getByRole("menuitem", { name: "Transformer en base de données" }).click();
  await expect(page.locator(".db-block .row-open")).toHaveText(["Pomme", "Poire"]);
  await expect(page.locator(".db-block .db-table td.col-number").first()).toHaveText("2");
  await expect(page.locator(".editor .tableWrapper")).toHaveCount(0);
  await page.locator(".editor .ProseMirror > p").last().click();
  await page.keyboard.press("Control+z");
  await expect(page.locator(".editor .tableWrapper")).toHaveCount(1);
});

test("un tableau aux cases vides, supprimé puis rétabli par Ctrl Z", async ({ page }) => {
  await openApp(page);
  await page.locator(".sidebar").getByRole("button", { name: "Nouvelle page", exact: true }).click();
  await page.locator(".page-title").fill("Essai");
  await page.locator(".editor .ProseMirror").click();
  await page.keyboard.type("/tableau");
  await page.keyboard.press("Enter");
  // Au-delà d'une demi-seconde, l'insertion et la suppression sont deux étapes de l'historique.
  await page.waitForTimeout(700);
  await page.locator(".table-menu").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.locator(".editor .tableWrapper")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".editor .tableWrapper")).toHaveCount(1);
});

const newPage = async (page: Page, title: string, text = "") => {
  await page.locator(".sidebar").getByRole("button", { name: "Nouvelle page", exact: true }).click();
  await page.locator('.pane.active .page-title, .panes:not(.split) .page-title').fill(title);
  if (text) {
    await page.locator('.pane.active .ProseMirror, .panes:not(.split) .ProseMirror').click();
    await page.keyboard.type(text);
  }
};
const row = (page: Page, name: string) => page.locator(".sidebar .tree-row", { hasText: name });
const inMenu = async (page: Page, name: string, item: string) => {
  await row(page, name).click({ button: "right" });
  await page.getByRole("menuitem", { name: item, exact: true }).click();
};
const main = (page: Page) => page.locator('[data-pane="main"]');
const side = (page: Page) => page.locator('[data-pane="side"]');

test("onglets : cachés tant qu'il n'y en a qu'un, ouverts du menu, du clic du milieu et au clavier", async ({ page }) => {
  await openApp(page, { prefs: { startView: "last" } });
  await newPage(page, "Alpha", "Texte alpha");
  await newPage(page, "Bravo", "Texte bravo");
  const tabs = page.locator(".tab");
  await expect(page.locator(".tabs")).toHaveCount(0);
  await inMenu(page, "Alpha", "Ouvrir dans un nouvel onglet");
  await expect(tabs).toHaveText(["Bravo", "Alpha"]);
  await expect(page.locator(".tab.on")).toHaveText("Alpha");
  await expect(page.locator(".ProseMirror")).toContainText("Texte alpha");
  await page.keyboard.press("Control+Tab");
  await expect(page.locator(".page-title")).toHaveValue("Bravo");
  // Clic du milieu : l'onglet s'ouvre derrière. La même page n'en ouvre pas deux.
  await newPage(page, "Charlie");
  await expect(tabs).toHaveText(["Charlie", "Alpha"]);
  await row(page, "Bravo").click({ button: "middle" });
  await row(page, "Bravo").click({ button: "middle" });
  await expect(tabs).toHaveText(["Charlie", "Bravo", "Alpha"]);
  await expect(page.locator(".page-title")).toHaveValue("Charlie");
  // Retrouvés au lancement suivant.
  const saved = await page.evaluate(() => localStorage.getItem("carnet.tabs.vault-e2e"));
  expect(JSON.parse(saved!).pages).toHaveLength(3);
  await page.keyboard.press("Control+w");
  await expect(tabs).toHaveText(["Bravo", "Alpha"]);
  await page.keyboard.press("Control+w");
  await expect(page.locator(".tabs")).toHaveCount(0);
  await page.keyboard.press("Control+w");
  await expect(page.locator(".page-title")).toHaveValue("Alpha");
});

test("deux pages côte à côte : chacune son texte, ses raccourcis et ses liens", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 820 });
  await openApp(page);
  await newPage(page, "Projet", "Budget serré");
  await newPage(page, "Compte rendu", "Réunion");
  await inMenu(page, "Projet", "Ouvrir à côté");
  await expect(main(page).locator(".page-title")).toHaveValue("Compte rendu");
  await expect(side(page).locator(".page-title")).toHaveValue("Projet");

  await main(page).locator(".ProseMirror").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" de lundi");
  await side(page).locator(".ProseMirror").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" cette année");
  await expect(main(page).locator(".ProseMirror")).toHaveText("Réunion de lundi");
  await expect(side(page).locator(".ProseMirror")).toHaveText("Budget serré cette année");
  // Ctrl Z ne défait que la page où l'on écrit, Ctrl F ne s'ouvre que là.
  await page.keyboard.press("Control+z");
  await expect(main(page).locator(".ProseMirror")).toHaveText("Réunion de lundi");
  await page.keyboard.press("Control+f");
  await expect(side(page).locator(".find-bar")).toBeVisible();
  await expect(main(page).locator(".find-bar")).toHaveCount(0);
  await page.keyboard.press("Escape");

  // La page de gauche n'est pas ouverte une seconde fois à droite.
  await row(page, "Compte rendu").click();
  await expect(side(page).locator(".page-title")).toHaveValue("Projet");
  await expect(main(page)).toHaveClass(/active/);
  // Les deux pages s'enregistrent.
  await row(page, "Projet").click();
  await expect(side(page)).toHaveClass(/active/);
  await page.keyboard.press("Control+w");
  await expect(side(page)).toHaveCount(0);
  await row(page, "Projet").click();
  await expect(page.locator(".ProseMirror")).toContainText("Budget serré");
});

test("page à côté : s'efface dans une fenêtre étroite et revient, sans perte", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 820 });
  await openApp(page);
  await newPage(page, "Un");
  await newPage(page, "Deux");
  await inMenu(page, "Un", "Ouvrir à côté");
  await side(page).locator(".ProseMirror").click();
  await page.keyboard.type("Pas encore enregistré");
  await page.setViewportSize({ width: 800, height: 700 });
  await expect(side(page)).toHaveCount(0);
  await page.setViewportSize({ width: 1400, height: 820 });
  await expect(side(page).locator(".ProseMirror")).toHaveText("Pas encore enregistré");
  expect((await new AxeBuilder({ page }).include(".panes").analyze()).violations.filter((v) => ["serious", "critical"].includes(v.impact!)).flatMap((v) => v.nodes.map((n) => `${v.id} ${n.html}`))).toEqual([]);
});

const emit = (page: Page, event: string, payload: unknown) => page.evaluate(([e, p]) => (window as unknown as { __carnetEmit: (e: string, p: unknown) => void }).__carnetEmit(e as string, p), [event, payload] as const);
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __carnetCalls: string[] }).__carnetCalls);

test("carte mentale dans une page : créée à côté, son image suit, et on la retire sans la perdre", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 820 });
  await openApp(page);
  await newPage(page, "Voyage", "/carte");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Quelle carte mentale afficher ?")).toBeFocused();
  await page.keyboard.type("Idées");
  await page.keyboard.press("Enter");
  await page.locator(".modal").getByRole("button", { name: "Créer" }).click();
  await expect(side(page).locator(".page-title")).toHaveValue("Idées");
  await side(page).locator(".mindmap").click({ position: { x: 20, y: 200 } });
  const block = main(page).locator(".canvas-block");
  await expect(block.locator(".db-block-title")).toHaveText("Idées");
  await side(page).getByRole("button", { name: "+ Enfant" }).click();
  await page.keyboard.type("Bateau");
  await page.keyboard.press("Enter");
  await expect.poll(async () => decodeURIComponent((await block.locator("img").getAttribute("src").catch(() => "")) ?? "")).toContain("Bateau");
  await page.keyboard.press("Escape");
  await side(page).getByTitle(/Fermer la page de droite/).click();
  await block.hover();
  await block.getByRole("button", { name: "Retirer de la page (l'original est gardé)" }).click();
  await expect(block).toHaveCount(0);
  // Elle est rangée sous la page où elle a été créée.
  await row(page, "Voyage").getByLabel("Déplier").click();
  await expect(row(page, "Idées")).toBeVisible();
});

test("dessin dans une page : un dessin existant, encore vide", async ({ page }) => {
  await openApp(page);
  await create(page, "Dessin");
  await page.locator(".page-title").fill("Plan");
  await newPage(page, "Travaux", "/dessin");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Quel dessin afficher ?")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".canvas-block")).toContainText("Encore vide");
  // On continue d'écrire dessous.
  await page.keyboard.type("Suite du texte");
  await expect(page.locator(".ProseMirror > p").last()).toHaveText("Suite du texte");
});

test("noter pendant que la note du jour est ouverte n'efface rien", async ({ page }) => {
  await openApp(page);
  await page.locator(".sidebar").getByText("Note du jour", { exact: true }).click();
  await page.locator(".ProseMirror").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("Déjà là");
  await emit(page, "capture-submit", { mode: "note", text: "Idée du matin" });
  await expect(page.locator(".ProseMirror")).toContainText("— Idée du matin");
  await page.keyboard.type(" et la suite");
  await page.locator(".sidebar").getByText("Accueil", { exact: true }).click();
  await page.locator(".sidebar").getByText("Note du jour", { exact: true }).click();
  await expect(page.locator(".ProseMirror")).toContainText("Déjà là");
  await expect(page.locator(".ProseMirror")).toContainText("— Idée du matin");
});

test("petite fenêtre de capture : la fenêtre principale enregistre, et le texte reste en cas d'échec", async ({ page }) => {
  await openApp(page);
  await emit(page, "capture-submit", { mode: "task", text: "Appeler Léa demain 14h" });
  await expect.poll(() => calls(page)).toContain("task_create");
  await page.locator(".sidebar").getByText("Tâches", { exact: true }).click();
  await expect(page.locator(".task-title")).toHaveText(["Appeler Léa"]);

  await page.goto("/capture.html?theme=dark&accent=blue");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const field = page.getByLabel("Ajouter : tâche");
  await expect(field).toBeFocused();
  await field.press("Tab");
  await page.keyboard.type("Dîner samedi 20h");
  await expect(page.locator(".quick-preview")).toContainText("20:00");
  await page.keyboard.press("Enter");
  await expect.poll(() => calls(page)).toContain("plugin:event|emit");
  await emit(page, "capture-done", { ok: false, message: "Aucun calendrier modifiable." });
  await expect(page.getByRole("status")).toContainText("Aucun calendrier modifiable.");
  await expect(page.getByLabel("Ajouter : événement")).toHaveValue("Dîner samedi 20h");
  await page.keyboard.press("Enter");
  await emit(page, "capture-done", { ok: true, message: "Événement ajouté" });
  await expect(page.getByLabel("Ajouter : événement")).toHaveValue("");
  await expect.poll(() => calls(page)).toContain("capture_hide");
});

test("historique : ce qui a changé depuis une version, mots à l'appui", async ({ page }) => {
  const text = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
  await openApp(page, { versions: [{ type: "doc", content: [text("Loyer de 700 euros"), text("Ligne retirée")] }] });
  await newPage(page, "Bail", "Loyer de 750 euros");
  await page.getByTitle("Options de la page").click();
  await page.getByRole("menuitem", { name: "Historique des versions…" }).click();
  const dialog = page.getByRole("dialog", { name: "Historique des versions" });
  await expect(dialog.locator(".history-preview")).toContainText("Ligne retirée");
  await expect(dialog.locator(".diff")).toHaveCount(0);
  await dialog.getByLabel("Voir ce qui a changé depuis").check();
  await expect(dialog.locator(".diff-line del")).toHaveText(["700", "Ligne retirée"]);
  await expect(dialog.locator(".diff-line ins")).toHaveText(["750"]);
});

test("historique d'une base : son tableau d'alors", async ({ page }) => {
  const state = { views: [], properties: [{ id: "x", databaseId: "d", name: "Prix", type: "number", options: {}, position: 1 }], rows: [{ id: "r", title: "Train", position: 1, values: { x: 120 } }] };
  await openApp(page, { versions: [state] });
  await create(page, "Base de données");
  await page.getByTitle("Options de la page").click();
  await page.getByRole("menuitem", { name: "Historique des versions…" }).click();
  await expect(page.locator(".db-version tbody tr")).toHaveText(["Train120"]);
  await page.getByLabel("Voir ce qui a changé depuis").check();
  await expect(page.locator(".diff del")).toContainText(["Train · Prix : 120"]);
});

test("recherche : expression exacte et mot exclu dans la palette", async ({ page }) => {
  await openApp(page, { tasks: [{ title: "Relire le bail signé" }, { title: "Relire le bail non signé" }] });
  await page.keyboard.press("Control+k");
  const field = page.locator(".palette input").first();
  const found = page.locator(".palette .hit", { hasText: "Relire" });
  await field.fill("bail signé");
  await expect(found).toHaveCount(2);
  await field.fill('"bail signé"');
  await expect(found).toHaveText([/Relire le bail signé/]);
  await field.fill("bail -non");
  await expect(found).toHaveText([/Relire le bail signé/]);
});

test("assistant : la conversation revient au lancement suivant, l'agenda n'est lu que si on l'accepte", async ({ page }) => {
  await openApp(page, { pages: 1, aiReplies: ["Bonjour !"], chats: { "00000000-0000-7000-8000-000000000001": [{ id: 4, role: "user", text: "Question d'hier" }, { id: 5, role: "assistant", text: "Réponse d'hier" }] } } as never);
  await row(page, "Page 0").click();
  await page.keyboard.press("Control+j");
  const panel = page.locator(".ai-panel");
  await expect(panel.locator(".ai-bubble")).toHaveText(["Question d'hier", "Réponse d'hier"]);
  await page.getByLabel("Message à l'assistant").fill("Bonjour");
  await page.keyboard.press("Enter");
  await expect(panel.locator(".ai-bubble")).toHaveText(["Question d'hier", "Réponse d'hier", "Bonjour", "Bonjour !"]);
  await panel.getByRole("button", { name: "Tout le carnet" }).click();
  await expect(panel).not.toContainText("ton agenda aussi");
  await panel.getByRole("button", { name: "Nouvelle conversation" }).click();
  await expect(panel.locator(".ai-bubble")).toHaveCount(0);

  await page.locator(".sidebar").getByText("Paramètres", { exact: true }).click();
  await page.locator(".settings-nav").getByText("Assistant IA").click();
  const agenda = page.getByLabel("L'assistant peut lire mes tâches et mon agenda");
  await expect(agenda).not.toBeChecked();
  await agenda.check();
  await row(page, "Page 0").click();
  await page.keyboard.press("Control+j");
  await panel.getByRole("button", { name: "Tout le carnet" }).click();
  await expect(panel).toContainText("Tes tâches et ton agenda aussi.");
});

const PHRASE = "cheval pile agrafe";
/** Premier verrouillage : le mot de passe commun se choisit dans le même dialogue. */
async function firstLock(page: Page) {
  await page.getByTitle("Options de la page").click();
  await page.getByRole("menuitem", { name: "Verrouiller avec un mot de passe…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=password]").first().fill(PHRASE);
  await dialog.locator("input[type=password]").last().fill(PHRASE);
  await dialog.getByLabel(/^Indice/).fill("écurie");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Verrouiller", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test("dossier verrouillé : un mot de passe pour tout, y compris ce qu'on y ajoute", async ({ page }) => {
  await openApp(page, { pages: 1 });
  await create(page, "Dossier");
  await page.locator(".folder-actions").getByRole("button", { name: "Page vide" }).click();
  await page.locator(".page-title").fill("Bilan");
  await page.locator(".crumb").first().click();
  await firstLock(page);
  await expect(page.locator(".badge.locked")).toHaveText("Chiffrée");

  // Une page ajoutée ensuite est protégée d'office, sans rien redemander.
  await page.locator(".folder-actions").getByRole("button", { name: "Page vide" }).click();
  await expect(page.locator(".badge.locked")).toHaveText("Chiffrée");
  await page.locator(".page-title").fill("Ordonnance");

  await page.getByTitle("Options de la page").click();
  // Le verrou se retire sur le dossier, pas page par page.
  await expect(page.getByRole("menuitem", { name: "Retirer le verrou…" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Reverrouiller maintenant" }).click();
  await expect(page.locator(".lock-screen")).toContainText("Cette page est verrouillée");
  await page.locator(".crumb").first().click();
  await expect(page.locator(".lock-screen")).toContainText("Ce dossier est verrouillé");
  await page.getByRole("button", { name: "Afficher l'indice" }).click();
  await expect(page.locator(".lock-screen")).toContainText("écurie");
  await page.getByLabel("Mot de passe", { exact: true }).fill("faux");
  await page.keyboard.press("Enter");
  await expect(page.locator(".lock-error")).toContainText("incorrect");
  await page.getByLabel("Mot de passe", { exact: true }).fill(PHRASE);
  await page.keyboard.press("Enter");
  await expect(page.locator(".folder-actions")).toBeVisible();
  await page.locator(".folder-view").getByText("Bilan").click();
  await expect(page.locator(".lock-screen")).toHaveCount(0);
  await expect(page.locator(".editor .ProseMirror")).toBeVisible();

  await page.locator(".crumb").first().click();
  await page.getByTitle("Options de la page").click();
  await page.getByRole("menuitem", { name: "Retirer le verrou…" }).click();
  await page.getByRole("dialog").locator("input[type=password]").fill(PHRASE);
  await page.getByRole("dialog").getByRole("button", { name: "Retirer le verrou" }).click();
  await expect(page.locator(".badge.locked")).toHaveCount(0);
  await page.locator(".folder-view").getByText("Bilan").click();
  await expect(page.locator(".badge.locked")).toHaveCount(0);
});

test("base verrouillée : fermée, elle demande le mot de passe, dans une page aussi", async ({ page }) => {
  await openApp(page);
  await create(page, "Base de données");
  await page.locator(".page-title").fill("Comptes");
  await newPage(page, "Notes");
  await page.locator(".editor .ProseMirror").click();
  await page.keyboard.type("/base");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Quelle base afficher ?")).toBeFocused();
  await page.keyboard.type("Comptes");
  await page.keyboard.press("Enter");
  await expect(page.locator(".editor .db-toolbar")).toBeVisible();
  await row(page, "Comptes").click();
  await firstLock(page);
  await expect(page.locator(".db-toolbar")).toBeVisible();
  await page.getByTitle("Options de la page").click();
  await page.getByRole("menuitem", { name: "Reverrouiller maintenant" }).click();
  await expect(page.locator(".lock-screen")).toContainText("Cette base est verrouillée");
  await row(page, "Notes").click();
  const inside = page.locator(".editor .lock-screen");
  await expect(inside).toContainText("Cette base est verrouillée");
  await inside.getByLabel("Mot de passe", { exact: true }).fill(PHRASE);
  await page.keyboard.press("Enter");
  await expect(inside).toHaveCount(0);
  await expect(page.locator(".editor .db-toolbar")).toBeVisible();
});

test("page : le mot de passe commun une fois entré, ou un mot de passe à elle", async ({ page }) => {
  await openApp(page);
  await newPage(page, "Une", "texte");
  await firstLock(page);
  await newPage(page, "Deux", "texte");
  await page.getByTitle("Options de la page").click();
  await page.getByRole("menuitem", { name: "Verrouiller avec un mot de passe…" }).click();
  const dialog = page.getByRole("dialog");
  // Déjà entré pour la session : rien à retaper.
  await expect(dialog.locator("input[type=password]")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Choisir un mot de passe pour cette page seulement" }).click();
  await expect(dialog.locator("input[type=password]")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await page.getByTitle("Options de la page").click();
  await page.getByRole("menuitem", { name: "Verrouiller avec un mot de passe…" }).click();
  await dialog.getByRole("button", { name: "Verrouiller", exact: true }).click();
  await expect(page.locator(".badge.locked")).toHaveText("Chiffrée");
  await page.locator(".sidebar").getByText("Paramètres", { exact: true }).click();
  await page.locator(".settings-nav").getByText("Pages verrouillées").click();
  await expect(page.locator(".card", { hasText: "Mot de passe commun" }).last()).toContainText("2 pages, bases ou dossiers sous ce mot de passe.");
});

/** Fichier Word ou Excel écrit par l'app : ses parties, gardées sur demande pour les ouvrir ailleurs. */
async function written(page: Page, name: string) {
  await expect.poll(() => page.evaluate(() => !!(window as never as { __zip?: unknown }).__zip)).toBe(true);
  const zip = await page.evaluate(() => (window as never as { __zip: { dest: string; parts: { path: string; text?: string }[] } }).__zip);
  if (process.env.OFFICE_OUT) (await import("node:fs")).writeFileSync(`${process.env.OFFICE_OUT}/${name}.json`, JSON.stringify(zip.parts));
  return { dest: zip.dest, text: (path: string) => zip.parts.find((p) => p.path === path)?.text ?? "" };
}

test("page exportée en Word : titres, listes, tableau, base et dessin", async ({ page }) => {
  await openApp(page, { rows: 3, saveTo: "C:/tmp/Compte rendu.docx" } as never);
  await newPage(page, "Compte rendu");
  await page.locator(".editor .ProseMirror").click();
  await page.keyboard.type("## Décisions");
  await page.keyboard.press("Enter");
  await page.keyboard.type("On garde **le devis** de l'été.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- un");
  await page.keyboard.press("Enter");
  await page.keyboard.type("deux");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("1. premier");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("[ ] rappeler");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/base");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Quelle base afficher ?")).toBeFocused();
  await page.keyboard.type("grosse");
  await page.keyboard.press("Enter");
  await expect(page.locator(".db-block .db-table tbody tr")).toHaveCount(3);
  await page.getByTitle("Options de la page").click();
  await page.getByRole("menuitem", { name: "Exporter en Word…" }).click();
  const file = await written(page, "docx");
  expect(file.dest).toBe("C:/tmp/Compte rendu.docx");
  const xml = file.text("word/document.xml");
  for (const text of ["Compte rendu", "Décisions", "le devis", "deux", "premier", "☐ "]) expect(xml).toContain(text);
  expect(xml).toContain("<w:tbl>");
  await expect(page.locator(".toast")).toContainText("Page exportée en Word");
});

test("vue exportée en Excel, classeur importé en bases", async ({ page }) => {
  await openApp(page, {
    rows: 3,
    saveTo: "C:/tmp/base.xlsx",
    archive: "C:/tmp/Budget 2026.xlsx",
    sheets: [
      { name: "Dépenses", rows: [["Poste", "Montant", "Le", "Payé"], ["Loyer", "750", "2026-12-01", "VRAI"], ["Train", "42.5", "2026-12-30", "FAUX"]] },
      { name: "Recettes", rows: [["Source", "Montant"], ["Salaire", "2000.5"]] },
      { name: "Notes", rows: [["seule"]] },
    ],
  } as never);
  await row(page, "Grosse base").click();
  await page.locator(".view-tab.on").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Exporter la vue en Excel…" }).click();
  const file = await written(page, "xlsx");
  expect(file.text("xl/worksheets/sheet1.xml")).toContain("Ligne 1");

  await create(page, "Importer (Notion, Obsidian, Markdown, Excel, CSV)…");
  await page.getByRole("button", { name: /Tableau Excel ou CSV/ }).click();
  await expect(page.locator(".page-title")).toHaveValue("Budget 2026");
  await expect(page.locator(".folder-view")).toContainText("Dépenses");
  await expect(page.locator(".folder-view")).toContainText("Recettes");
  await expect(page.locator(".folder-view")).not.toContainText("Notes");
  await page.locator(".folder-view").getByText("Dépenses").click();
  await expect(page.locator(".db-table thead")).toContainText("Montant");
  await expect(cell(page, 1, 1)).toHaveText("42,5");
  await expect(cell(page, 0, 3).getByRole("checkbox")).toBeChecked();
});

test("dossier de l'ordinateur : modifié sur place, suivi quand un autre programme y touche", async ({ page }) => {
  await openApp(page, {
    archive: "C:/projets/site",
    linked: [
      { path: "index.html", content: "<!doctype html><h1>Accueil</h1>" },
      { path: "style.css", content: "h1 {}" },
    ],
  } as never);
  await create(page, "Dossier de code de l'ordinateur…");
  await expect(page.locator(".page-title")).toHaveValue("site");
  await expect(page.locator(".toast")).toContainText("Il n'est pas dans les sauvegardes de Carnet.");
  await expect(page.locator(".code-link")).toContainText("C:/projets/site");
  // Rien à verrouiller, dupliquer ni comparer : le coffre n'a que le nom.
  await page.getByTitle("Options de la page").click();
  await expect(page.getByRole("menuitem", { name: "Déplacer vers…" })).toBeVisible();
  for (const name of ["Verrouiller avec un mot de passe…", "Historique des versions…", "Dupliquer"]) await expect(page.getByRole("menuitem", { name })).toHaveCount(0);
  await page.keyboard.press("Escape");

  const editor = page.locator(".cm-content");
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("<p>ici</p>");
  await expect(page.locator(".save-indicator")).toHaveText("Enregistré");

  // Un autre programme change le fichier ouvert : il s'affiche, sans rien réenregistrer.
  await page.evaluate(() => {
    (window as never as { __elsewhere: unknown }).__elsewhere = { doc: { files: [{ path: "index.html", content: "<!doctype html><h1>Ailleurs</h1>" }, { path: "nouveau.js", content: "1" }], folders: [] }, notices: [] };
    window.dispatchEvent(new Event("focus"));
  });
  await expect(editor).toContainText("Ailleurs");
  await expect(page.locator(".code-files")).toContainText("nouveau.js");
  await expect(page.locator(".code-files")).not.toContainText("style.css");
  await expect(page.frameLocator(".code-preview iframe").locator("h1")).toHaveText("Ailleurs");

  // Conflit : le cœur a rangé la version de Carnet à côté, et le dit.
  await page.evaluate(() => {
    (window as never as { __elsewhere: unknown }).__elsewhere = { doc: null, notices: ["« a.css » a aussi été modifié par un autre programme : ta version est dans « a (Carnet).css »."] };
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.locator(".toast").last()).toContainText("a (Carnet).css");

  await page.locator(".code-files").getByRole("button", { name: "Plus d'actions" }).click();
  await page.getByRole("menuitem", { name: "Copier dans le coffre, sans plus le suivre" }).click();
  await expect(page.locator(".code-link")).toHaveCount(0);
  await expect(page.locator(".code-files")).toContainText("nouveau.js");
  await page.getByTitle("Options de la page").click();
  await expect(page.getByRole("menuitem", { name: "Verrouiller avec un mot de passe…" })).toBeVisible();
});

test("dossier de l'ordinateur introuvable : on le choisit à nouveau", async ({ page }) => {
  await openApp(page, { archive: "D:/cle/site", linked: [{ path: "a.txt", content: "bonjour" }] } as never);
  await create(page, "Dossier de code de l'ordinateur…");
  await expect(page.locator(".cm-content")).toContainText("bonjour");
  await row(page, "site").click();
  await page.evaluate(() => {
    const w = window as never as { __TAURI_INTERNALS__: { invoke: (c: string, a?: object, o?: object) => Promise<unknown> } };
    const real = w.__TAURI_INTERNALS__.invoke;
    let gone = true;
    w.__TAURI_INTERNALS__.invoke = async (c, a, o) => {
      if (c === "code_link_choose") gone = false;
      const r = await real(c, a, o);
      return c === "page_get_content" && gone ? { ...(r as object), data: { files: [], link: "D:/cle/site", missing: true } } : r;
    };
  });
  await newPage(page, "Ailleurs");
  await row(page, "site").click();
  await expect(page.locator(".code-empty")).toContainText("n'est pas sur cet ordinateur");
  await page.getByRole("button", { name: "Choisir le dossier…" }).click();
  await expect(page.locator(".cm-content")).toContainText("bonjour");
});

test("page ouverte à côté : accueil, tâches, calendrier et paramètres tiennent dans leur moitié", async ({ page }) => {
  await openApp(page, { pages: 2, tasks: [{ title: "Appeler la banque demain matin sans faute", due: "2026-12-31T09:00:00" }] });
  await row(page, "Page 0").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Ouvrir à côté" }).click();
  await expect(page.locator(".pane.side")).toBeVisible();
  const main = page.locator('.pane[data-pane="main"] > .main');
  for (const [view, sign] of [["Accueil", ".home"], ["Tâches", ".task-row"], ["Calendrier", ".cal-month"], ["Paramètres", ".settings-content"]]) {
    await page.locator(".sidebar").getByText(view, { exact: true }).first().click();
    await expect(main.locator(sign).first()).toBeVisible();
    expect(await main.evaluate((m) => m.scrollWidth - m.clientWidth), view).toBeLessThanOrEqual(0);
  }
  await page.locator(".sidebar").getByText("Accueil", { exact: true }).click();
  // Une seule colonne : le titre d'une tâche de la semaine reste lisible.
  await expect.poll(() => page.locator(".home-columns").evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").length)).toBe(1);
});

test("base renommée à l'instant : la colonne liée prend le nouveau nom, même si le disque traîne", async ({ page }) => {
  await openApp(page, { slow: { page_rename: 2500 } } as never);
  await create(page, "Base de données");
  await nameBase(page, "Clients");
  await create(page, "Base de données");
  await nameBase(page, "Factures");
  await page.getByTitle("Ajouter une propriété").click();
  await page.locator(".popover").getByRole("button", { name: "Relation", exact: true }).click();
  await page.getByLabel("Base liée").selectOption({ label: "Clients" });
  await page.getByLabel("Afficher aussi dans « Clients »").check();
  await page.keyboard.press("Escape");
  await openBase(page, "Clients");
  await expect(page.locator(".db-table th").getByRole("button", { name: "Factures", exact: true })).toBeVisible();
});

test("ligne nommée plus vite que l'écran ne suit : pas de fenêtre en trop", async ({ page }) => {
  await openApp(page);
  await create(page, "Base de données");
  await page.evaluate(() =>
    new MutationObserver((_, o) => {
      const field = document.querySelector<HTMLInputElement>(".naming");
      if (!field) return;
      o.disconnect();
      field.value = "Éclair";
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    }).observe(document.body, { childList: true, subtree: true }),
  );
  await page.getByRole("button", { name: "+ Nouvelle ligne" }).click();
  await expect(page.locator(".row-open")).toHaveText(["Éclair"]);
  await page.waitForTimeout(900);
  await expect(page.locator(".modal")).toHaveCount(0);
});

test("clic du milieu sur une page : rien ne se colle dans le titre ouvert (Linux)", async ({ page }) => {
  await openApp(page, { pages: 2 });
  await row(page, "Page 0").click();
  await page.evaluate(() => window.addEventListener("mouseup", (e) => ((window as never as { __kept: boolean }).__kept = e.defaultPrevented)));
  const kept = () => page.evaluate(() => (window as never as { __kept: boolean }).__kept);
  await row(page, "Page 0").click({ button: "middle" });
  expect(await kept()).toBe(true);
  // Dans le texte et le titre, il colle comme partout sous Linux.
  await page.locator(".editor .ProseMirror p").first().click({ button: "middle" });
  expect(await kept()).toBe(false);
  await page.locator(".page-title").click({ button: "middle" });
  expect(await kept()).toBe(false);
});
