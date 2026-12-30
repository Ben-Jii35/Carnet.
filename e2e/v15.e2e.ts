import { expect, test, type Locator, type Page } from "@playwright/test";
import { openApp } from "./helpers";

// Un élément introuvable échoue vite, sans attendre la fin du test.
test.use({ actionTimeout: 6000 });

/** Éléments qui sortent du cadre de `box`, à gauche ou à droite. */
const outside = (box: Locator) =>
  box.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [...el.querySelectorAll<HTMLElement>("*")].filter((x) => x.offsetParent && (x.getBoundingClientRect().right > r.right + 1 || x.getBoundingClientRect().left < r.left - 1)).map((x) => x.className || x.tagName);
  });

const sidebar = (page: Page) => page.locator(".sidebar");
async function create(page: Page, label: string) {
  await sidebar(page).getByTitle("Modèles et import").click();
  await page.getByRole("menuitem", { name: label, exact: true }).click();
}

test("la fenêtre Importer contient toute sa liste, même étroite", async ({ page }) => {
  await openApp(page);
  await create(page, "Importer (Notion, Obsidian, Markdown, Excel, CSV)…");
  const dialog = page.getByRole("dialog", { name: "Importer" });
  await expect(dialog.getByRole("button", { name: /Notion/ }).first()).toBeVisible();
  expect(await outside(dialog)).toEqual([]);
  await page.setViewportSize({ width: 720, height: 480 });
  expect(await outside(dialog)).toEqual([]);
  expect((await dialog.boundingBox())!.height).toBeLessThanOrEqual(480);
});

test("un dossier de code a un nom dès sa création, comme un dossier", async ({ page }) => {
  await openApp(page);
  await create(page, "Dossier de code (HTML)");
  await expect(page.locator(".page-title")).toHaveValue("Nouveau dossier de code");
});

test("« Nouvelle page » est en bas des raccourcis", async ({ page }) => {
  await openApp(page);
  await expect(page.locator(".sidebar-actions > *").last()).toContainText("Nouvelle page");
});

test("diagramme et camembert d'une base", async ({ page }) => {
  await openApp(page);
  await create(page, "Base de données");
  for (const [name, status] of [["Un", "À faire"], ["Deux", "À faire"], ["Trois", "Terminé"]]) {
    await page.locator(".db-toolbar").getByRole("button", { name: "Nouvelle ligne" }).click();
    await page.locator(".naming").fill(name);
    await page.keyboard.press("Enter");
    const row = page.locator(".db-table tbody tr", { has: page.getByText(name, { exact: true }) });
    await row.locator(".col-select button").first().click();
    await page.locator(".popover").getByText(status, { exact: true }).click();
    await page.keyboard.press("Escape");
  }
  await page.getByTitle("Ajouter une vue").click();
  await page.getByRole("menuitem", { name: "Vue Camembert" }).click();
  await expect(page.locator(".chart-slice")).toHaveCount(2);
  await expect(page.locator(".chart-legend tbody tr").first()).toContainText(/À faire.*2.*66,7/);
  await expect(page.locator(".chart-legend tfoot")).toContainText("3");
  await page.getByRole("group", { name: "Forme du diagramme" }).getByRole("button", { name: "Barres" }).click();
  // Le nom donné par défaut suit la forme.
  await expect(page.locator(".view-tab.on")).toHaveText("Diagramme");
  await expect(page.locator(".chart-bars tr")).toHaveCount(3);
  await expect(page.locator(".chart-bars tr").nth(2)).toContainText("Terminé");
});

test("vues : changer de forme, dupliquer, déplacer, annuler", async ({ page }) => {
  await openApp(page, { rows: 6 });
  await sidebar(page).getByText("Grosse base").click();
  const tabs = page.locator(".view-tab:not(.add):not(.more)");
  const options = page.getByRole("button", { name: /Options de la vue/ });
  await options.click();
  await page.getByRole("menuitem", { name: "Dupliquer la vue" }).click();
  await expect(tabs.last()).toHaveText("table (copie)");
  await options.click();
  await page.getByRole("menuitem", { name: "Vers la gauche" }).click();
  await expect(tabs.nth(3)).toHaveText("table (copie)");
  await options.click();
  await page.getByRole("menuitem", { name: "Changer de forme…" }).click();
  await page.getByRole("menuitem", { name: "Liste", exact: true }).click();
  await expect(page.locator(".db-list-row")).toHaveCount(6);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".db-table")).toBeVisible();
});

test("colonnes : trier, masquer et déplacer depuis l'en-tête", async ({ page }) => {
  await openApp(page, { rows: 6 });
  await sidebar(page).getByText("Grosse base").click();
  const heads = page.locator(".db-table th[data-col] .th-btn");
  await expect(heads).toHaveText(["Prix", "Ville", "Date"]);
  await heads.first().click();
  await page.getByRole("button", { name: "Trier, décroissant" }).click();
  await expect(page.locator(".db-table tbody tr[class], .db-table tbody tr").filter({ hasText: "Ligne" }).first()).toContainText("Ligne 5");
  await heads.first().click();
  await page.getByRole("button", { name: "Vers la droite" }).click();
  await expect(heads).toHaveText(["Ville", "Prix", "Date"]);
  await heads.nth(2).dragTo(heads.first(), { targetPosition: { x: 4, y: 10 } });
  await expect(heads).toHaveText(["Date", "Ville", "Prix"]);
  await heads.nth(1).click();
  await page.getByRole("button", { name: "Masquer dans la vue" }).click();
  await expect(heads).toHaveText(["Date", "Prix"]);
});

test("grouper par mois ou par texte, dans un tableau et une liste, et replier", async ({ page }) => {
  await openApp(page, { rows: 6 });
  await sidebar(page).getByText("Grosse base").click();
  const group = async (name: string) => {
    await page.locator(".db-toolbar").getByRole("button", { name: /^Grouper/ }).click();
    await page.locator(".popover").getByRole("button", { name, exact: true }).click();
    await page.keyboard.press("Escape");
  };
  await group("Date");
  await expect(page.locator(".group-toggle")).toHaveText(/janvier 2026\s*6/);
  await page.locator(".group-toggle").click();
  await expect(page.getByText("Ligne 3", { exact: true })).toHaveCount(0);
  // Une ligne cachée par un groupe replié n'est pas sélectionnée : Suppr ne la touche pas.
  await page.locator(".group-toggle").click();
  await page.getByRole("checkbox", { name: "Tout sélectionner" }).check();
  await expect(page.locator(".db-table tr.selected")).toHaveCount(6);
  await page.locator(".group-toggle").click();
  await expect(page.getByRole("checkbox", { name: "Tout sélectionner" })).not.toBeChecked();
  await page.keyboard.press("Delete");
  await page.locator(".group-toggle").click();
  await expect(page.locator(".group-toggle")).toHaveText(/6/);
  await page.keyboard.press("Escape");
  await page.locator(".view-tab", { hasText: "list" }).click();
  await group("Ville");
  await expect(page.locator(".db-list-group")).toHaveCount(6);
});

const branch = (page: Page) => sidebar(page).locator("[data-page-id]", { hasText: "Site" });
const inTree = (page: Page, name: string) => sidebar(page).locator(".code-row", { hasText: name });
const inExplorer = (page: Page, name: string) => page.locator(".code-tree .code-row", { hasText: name });
/** Un dossier de code « Site », déplié dans la barre latérale. */
async function site(page: Page) {
  await create(page, "Dossier de code (HTML)");
  await page.locator(".page-title").fill("Site");
  await expect(page.locator(".code-tab.on")).toContainText("index.html");
  await branch(page).getByRole("button", { name: "Déplier" }).click();
  await expect(inTree(page, "index.html")).toBeVisible();
}

test("dossier de code : c'est un dossier de l'arborescence, ses fichiers s'ouvrent d'un clic", async ({ page }) => {
  await openApp(page);
  await site(page);
  await expect(inTree(page, "")).toHaveText(["index.html", "script.js", "style.css"]);
  await inTree(page, "style.css").click();
  await expect(page.locator(".code-tab.on")).toContainText("style.css");
  await expect(page.locator(".cm-content")).toContainText("color: teal");

  // Depuis une autre page : un clic sur un fichier rouvre l'interface sur lui.
  await sidebar(page).getByRole("button", { name: "Accueil" }).click();
  await inTree(page, "script.js").click();
  await expect(page.locator(".code-tab.on")).toContainText("script.js");
  // Les onglets déjà ouverts sont toujours là.
  await expect(page.locator(".code-tab")).toHaveCount(3);

  // Créer dans le dossier sans l'avoir ouvert.
  await sidebar(page).getByRole("button", { name: "Accueil" }).click();
  await branch(page).hover();
  await branch(page).getByTitle("Ajouter au dossier de code").click();
  await page.getByRole("menuitem", { name: "Nouveau dossier" }).click();
  await page.keyboard.type("img");
  await page.keyboard.press("Enter");
  await expect(inTree(page, "img")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".code-view")).toHaveCount(0);
  await inTree(page, "img").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Nouveau fichier" }).click();
  await page.keyboard.type("logo.svg");
  await page.keyboard.press("Enter");
  await expect(page.locator(".code-tab.on")).toContainText("logo.svg");
  await expect(inTree(page, "logo.svg")).toHaveAttribute("aria-level", "3");
});

test("dossier de code : modifier et voir le résultat, un Ctrl Z par fichier", async ({ page }) => {
  await openApp(page);
  await site(page);
  const preview = page.frameLocator(".code-preview iframe");
  await preview.getByRole("button", { name: "0 clic" }).click();
  await expect(preview.getByRole("button")).toHaveText("1 clic");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("<p>Ajout");
  await expect(preview.getByText("Ajout")).toBeVisible();
  // Ouvrir la feuille de style ne change pas la page montrée.
  await inExplorer(page, "style.css").click();
  await expect(preview.getByText("Ajout")).toBeVisible();
  await page.locator(".code-tab", { hasText: "index.html" }).locator(".code-tab-name").click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+z");
  await expect(page.locator(".cm-content")).not.toContainText("Ajout");
  // Ctrl / commente la ligne au lieu d'ouvrir les raccourcis de Carnet.
  await page.keyboard.press("Control+/");
  await expect(page.locator(".cm-activeLine")).toContainText("<!--");
  await page.getByRole("button", { name: "Aperçu", exact: true }).click();
  await expect(page.locator(".cm-editor")).toBeHidden();
  await expect(preview.getByRole("heading", { name: "Bonjour !" })).toBeVisible();
});

test("dossier de code : renommer, déplacer, dupliquer, supprimer et annuler", async ({ page }) => {
  await openApp(page);
  await site(page);
  await page.locator(".code-files").getByRole("button", { name: "Nouveau dossier" }).click();
  await page.keyboard.type("css");
  await page.keyboard.press("Enter");
  // Glisser un fichier ouvert dans un dossier : son onglet le suit, son texte aussi.
  await inExplorer(page, "style.css").click();
  await inExplorer(page, "style.css").dragTo(inExplorer(page, "css").first());
  await expect(inExplorer(page, "style.css")).toHaveAttribute("title", "css/style.css");
  await expect(page.locator(".code-tab.on .code-tab-name")).toHaveAttribute("title", "css/style.css");
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("p {color: red");
  await expect(page.locator(".save-indicator")).toContainText("Enregistré");

  // F2 renomme sur place, dans la barre latérale aussi ; le dossier entier suit.
  await inTree(page, "css").first().focus();
  await page.keyboard.press("F2");
  await page.keyboard.type("styles");
  await page.keyboard.press("Enter");
  await expect(inTree(page, "style.css")).toHaveAttribute("title", "styles/style.css");
  await expect(page.locator(".cm-content")).toContainText("p {color: red}");

  // Un nom déjà pris est refusé.
  await inExplorer(page, "script.js").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renommer" }).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("INDEX.html");
  await page.keyboard.press("Enter");
  await expect(page.getByText("« INDEX.html » existe déjà dans ce dossier.")).toBeVisible();

  await inExplorer(page, "script.js").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Dupliquer" }).click();
  await expect(inExplorer(page, "script copie.js")).toBeVisible();

  await inExplorer(page, "styles").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Supprimer" }).click();
  await expect(inExplorer(page, "style")).toHaveCount(0);
  await expect(page.locator(".code-tab", { hasText: "style.css" })).toHaveCount(0);
  // « Annuler » marche même après avoir quitté la page.
  await sidebar(page).getByRole("button", { name: "Accueil" }).click();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(inTree(page, "style.css")).toBeVisible();
  await inTree(page, "style.css").click();
  await expect(page.locator(".cm-content")).toContainText("p {color: red}");
});

test("dossier de code : onglets, ouverture rapide, recherche et remplacement partout", async ({ page }) => {
  await openApp(page);
  await site(page);
  await page.keyboard.press("Control+p");
  await page.keyboard.type("scr");
  await page.keyboard.press("Enter");
  await expect(page.locator(".code-tab.on")).toContainText("script.js");
  await expect(page.locator(".cm-content")).toBeFocused();
  await page.keyboard.press("Control+w");
  await expect(page.locator(".code-tab")).toHaveCount(1);

  await page.keyboard.press("Control+Shift+f");
  await expect(page.locator(".layout.focus")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Rechercher dans les fichiers" }).fill("compteur");
  await expect(page.locator(".code-search [role=status]")).toContainText("2 résultats · 2 fichiers");
  await page.locator(".code-result").last().click();
  await expect(page.locator(".code-tab.on")).toContainText("script.js");
  await expect(page.locator(".code-status")).toContainText("Ligne 2");
  await expect(page.locator(".code-status")).toContainText("8 caractères sélectionnés");
  await page.getByRole("textbox", { name: "Remplacer par" }).fill("clics");
  await page.locator(".code-search").getByRole("button", { name: "Tout" }).click();
  await expect(page.getByText("2 remplacements faits")).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("#clics");
  await expect(page.frameLocator(".code-preview iframe").locator("#clics")).toBeVisible();
  // « Annuler » rend le texte partout, fichiers fermés compris.
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".cm-content")).toContainText("#compteur");
  await expect(page.frameLocator(".code-preview iframe").locator("#compteur")).toBeVisible();
  // Un second appui remet le clavier dans la recherche, pas dans le code.
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+Shift+f");
  await expect(page.getByRole("textbox", { name: "Rechercher dans les fichiers" })).toBeFocused();

  await page.getByRole("button", { name: "Explorateur" }).click();
  await expect(page.locator(".code-files")).toHaveCount(0);
  // Renommer depuis un onglet ramène l'explorateur, où le nom se saisit.
  await page.locator(".code-tab.on").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renommer" }).click();
  await expect(page.locator(".code-tree .tree-rename")).toBeFocused();
  await page.keyboard.press("Escape");
  // En mode Aperçu, choisir un fichier qui n'est pas une page montre l'éditeur.
  await page.getByRole("button", { name: "Aperçu", exact: true }).click();
  await inTree(page, "style.css").click();
  await expect(page.locator(".cm-content")).toContainText("color: teal");
});

test("dossier de code : la frappe n'est jamais perdue (réimport, page quittée)", async ({ page }) => {
  await openApp(page);
  await site(page);
  const preview = page.frameLocator(".code-preview iframe");
  const code = page.locator(".cm-content");
  await expect(code).toContainText("Bonjour");
  const pick = async (item: string, file: { name: string; mimeType: string; buffer: Buffer }) => {
    await branch(page).hover();
    await branch(page).getByTitle("Ajouter au dossier de code").click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("menuitem", { name: item }).click();
    await (await chooser).setFiles(file);
  };
  // Le fichier ouvert est remplacé par un fichier de l'ordinateur : l'éditeur suit, et la suite de la frappe compte.
  await pick("Ajouter des fichiers…", { name: "index.html", mimeType: "text/html", buffer: Buffer.from("<!doctype html>\n<h1>Importé</h1>\n") });
  await expect(code).toContainText("Importé");
  await code.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("<p>Suite");
  await expect(preview.getByText("Suite")).toBeVisible();
  await page.keyboard.type(" immédiate");
  await sidebar(page).getByRole("button", { name: "Accueil" }).click();
  await branch(page).click();
  await expect(code).toContainText("Suite immédiate");
  // Importer par-dessus un fichier s'annule aussi.
  await pick("Ajouter des fichiers…", { name: "style.css", mimeType: "text/css", buffer: Buffer.from("/* autre */") });
  await expect(page.getByText("1 fichier remplacé").last()).toBeVisible();
  await expect(code).toContainText("autre");
  await page.getByRole("button", { name: "Annuler" }).last().click();
  await expect(code).toContainText("teal");
  // Une image s'affiche au lieu de son contenu.
  await pick("Ajouter des fichiers…", { name: "point.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  await expect(page.locator(".code-binary img")).toBeVisible();
});

test("dossier de code : console, erreurs qui mènent à leur ligne, internet bloqué, navigateur", async ({ page }) => {
  await openApp(page);
  await site(page);
  await inExplorer(page, "script.js").click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText('localStorage.setItem("a", 1);\nconsole.log("valeur", { a: localStorage.getItem("a") });\nfetch("https://exemple.fr/x").catch(() => {});\ninconnue();');
  const status = page.locator(".code-status").getByRole("button").first();
  await expect(status).toHaveText("2 erreurs");
  await status.click();
  const entries = page.locator(".code-entry");
  await expect(entries.filter({ hasText: 'valeur {"a":"1"}' })).toHaveCount(1);
  await expect(entries.filter({ hasText: "n'a pas accès à internet" })).toContainText("exemple.fr");
  await page.getByRole("textbox", { name: "Exécuter du JavaScript dans la page" }).fill('document.querySelector("h1").textContent');
  await page.keyboard.press("Enter");
  await expect(entries.last()).toContainText("Bonjour !");
  await page.locator(".code-tab", { hasText: "index.html" }).locator(".code-tab-name").click();
  await page.getByRole("button", { name: "script.js:6" }).last().click();
  await expect(page.locator(".code-tab.on")).toContainText("script.js");
  await expect(page.locator(".cm-activeLine")).toHaveText("inconnue();");

  await page.getByRole("button", { name: "Téléphone (390 px)" }).click();
  await expect(page.locator(".code-preview iframe")).toHaveCSS("width", "390px");
  // Réduit au besoin : la page simulée tient toujours en entier dans le panneau.
  expect(await outside(page.locator(".code-preview"))).toEqual([]);
  await page.locator(".code-preview").getByRole("button", { name: "Ouvrir dans le navigateur" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __carnetBrowser?: string }).__carnetBrowser)).toBe("index.html");
});

test("dossier de code : l'assistant le crée, puis le modifie ; Annuler rétablit", async ({ page }) => {
  await openApp(page, {
    aiReplies: [
      '<edit op="create" kind="code" title="Minuteur"><file path="index.html"><!doctype html>\n<h1>Minuteur</h1>\n<p>25:00</p></file></edit>Voilà.',
      '<edit op="lines" file="index.html" from="3"><p>10:00</p></edit><edit op="file" file="app.js">let a = 1;</edit>Changé.',
    ],
  });
  await create(page, "Page vide");
  await page.locator(".page-topbar").getByTitle(/Assistant IA/).click();
  const ask = async (text: string) => {
    await page.getByRole("textbox", { name: "Message à l'assistant" }).fill(text);
    await page.keyboard.press("Enter");
  };
  await ask("Crée un minuteur");
  await page.getByRole("button", { name: "Ouvrir « Minuteur »" }).click();
  const preview = page.frameLocator(".code-preview iframe");
  await expect(preview.getByText("25:00")).toBeVisible();
  await page.locator(".page-topbar").getByTitle(/Assistant IA/).click();
  await ask("Dix minutes");
  await expect(preview.getByText("10:00")).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("10:00");
  await expect(page.locator(".code-tree .code-row", { hasText: "app.js" })).toBeVisible();
  await page.locator(".ai-applied").getByRole("button", { name: "Annuler" }).click();
  await expect(preview.getByText("25:00")).toBeVisible();
  await expect(page.locator(".code-tree .code-row", { hasText: "app.js" })).toHaveCount(0);
});

test("couvertures fournies et ligne sous le titre", async ({ page }) => {
  await openApp(page);
  await create(page, "Page vide");
  await expect(page.locator(".title-rule")).toBeVisible();
  await page.locator(".page-head").hover();
  await page.getByRole("button", { name: "Ajouter une couverture" }).click();
  const dialog = page.getByRole("dialog", { name: "Couverture" });
  expect(await outside(dialog)).toEqual([]);
  await dialog.getByRole("button", { name: "Collines" }).click();
  await expect(page.locator(".cover img")).toHaveAttribute("src", /carnet/);
  await expect(dialog).toHaveCount(0);
});

test("le + d'un dossier crée tout dans ce dossier, page web comprise", async ({ page }) => {
  await openApp(page, { web: "<html><head><title>Article</title></head><body><article><h1>Article</h1><p>Un texte assez long pour être gardé.</p></article></body></html>" });
  await create(page, "Dossier");
  await page.locator(".page-title").fill("Lectures");
  const folder = sidebar(page).getByRole("treeitem", { name: /Lectures/ });
  const plus = async (label: string) => {
    await folder.hover();
    await folder.getByTitle("Créer dans ce dossier").click();
    await page.getByRole("menuitem", { name: label, exact: true }).click();
  };
  for (const label of ["Page vide", "Sous-dossier", "Base de données", "Dessin", "Carte mentale", "Dossier de code (HTML)"]) await plus(label);
  await plus("Page web (adresse)…");
  await page.getByRole("dialog").getByRole("textbox").fill("exemple.fr/article");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Page enregistrée dans « Lectures »")).toBeVisible();
  // Tout est sous « Lectures », et aucun dossier « Pages web » n'a été créé.
  await expect(sidebar(page).locator("[role=treeitem][aria-level='1']")).toHaveCount(1);
  await expect(sidebar(page).locator("[role=treeitem][aria-level='2']")).toHaveCount(7);
  await expect(sidebar(page).getByRole("treeitem", { name: "Pages web" })).toHaveCount(0);

  await folder.hover();
  await folder.getByTitle("Créer dans ce dossier").click();
  await page.getByRole("menuitem", { name: /^Importer/ }).click();
  await expect(page.getByRole("dialog", { name: "Importer dans « Lectures »" })).toBeVisible();
});

const travail = { id: "c", name: "Travail", color: "#3b72c4", icon: null, pages: 0, tasks: 1, events: 0 };

test("tâches : liste vide, pas de filtre inutile, un exemple remplit le champ", async ({ page }) => {
  await openApp(page, { categories: [travail] });
  await sidebar(page).getByRole("button", { name: "Tâches" }).click();
  await expect(page.locator(".cat-filter")).toHaveCount(0);
  await page.getByRole("button", { name: "Sport tous les lundis" }).click();
  await expect(page.locator(".quick-input")).toBeFocused();
  await expect(page.locator(".quick-hint")).toContainText("chaque semaine");
  await page.keyboard.press("Enter");
  await expect(page.locator(".task-row", { hasText: "Sport" })).toBeVisible();
  await expect(page.locator(".quick-input")).toHaveValue("");
  await expect(page.locator(".tasks-empty")).toHaveCount(0);
});

test("tâches : filtre par catégorie avec le nombre de tâches", async ({ page }) => {
  await openApp(page, { categories: [travail], tasks: [{ id: "t1", title: "Devis" }, { id: "t2", title: "Pain" }], assign: { task: { t1: ["c"] } } });
  await sidebar(page).getByRole("button", { name: "Tâches" }).click();
  await expect(page.locator(".cat-filter button")).toHaveText([/Toutes\s*2/, /Travail\s*1/]);
  await page.locator(".cat-filter button").nth(1).click();
  await expect(page.locator(".task-row")).toHaveText([/Devis/]);
  // Rien de cette catégorie parmi les terminées : le filtre choisi reste visible pour pouvoir l'enlever.
  await page.getByRole("button", { name: /^Terminées/ }).click();
  await page.locator(".cat-filter button").first().click();
  await expect(page.locator(".cat-filter")).toHaveCount(0);
});

test("tâche : page liée choisie dans l'arborescence, ou cherchée", async ({ page }) => {
  await openApp(page, { pages: 12, tasks: [{ id: "t1", title: "Devis" }] });
  await sidebar(page).getByRole("button", { name: "Tâches" }).click();
  await page.locator(".task-row").click();
  await page.getByLabel("Page liée").click();
  const tree = page.getByRole("tree", { name: "Pages" }).last();
  // Repliée au départ : « Page 0 » contient les suivantes.
  await expect(tree.getByRole("treeitem", { name: "Page 3" })).toHaveCount(0);
  await tree.getByRole("treeitem", { name: "Page 0" }).getByRole("button", { name: "Déplier" }).click();
  await tree.getByRole("treeitem", { name: "Page 3" }).click();
  await expect(page.locator(".page-pick")).toHaveText(/Page 0\s*Page 3/);
  // Rouvert, l'arbre montre la page choisie ; la recherche et Entrée en prennent une autre.
  await page.getByLabel("Page liée").click();
  await expect(tree.getByRole("treeitem", { name: "Page 3" })).toHaveAttribute("aria-selected", "true");
  await page.getByPlaceholder("Chercher une page…").fill("page 11");
  await page.keyboard.press("Enter");
  await expect(page.locator(".page-pick")).toContainText("Page 11");
});

test("tâche : notes verrouillées avec le mot de passe des Paramètres", async ({ page }) => {
  await openApp(page, { tasks: [{ id: "t1", title: "Banque", notes: "code 4815" }] });
  const open = async () => {
    await sidebar(page).getByRole("button", { name: "Tâches" }).click();
    await page.locator(".task-row").click();
  };
  await open();
  expect(await outside(page.locator(".task-detail"))).toEqual([]);
  await page.locator(".notes-lock").click();
  await page.getByRole("button", { name: "Définir dans les Paramètres" }).click();
  await page.getByRole("button", { name: "Définir un mot de passe…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=password]").first().fill("cheval pile agrafe");
  await dialog.locator("input[type=password]").last().fill("cheval pile agrafe");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Définir" }).click();
  await expect(dialog).toHaveCount(0);

  await open();
  await page.locator(".notes-lock").click();
  const notes = page.getByRole("textbox", { name: "Notes", exact: true });
  await expect(page.locator(".notes-head .badge")).toContainText("Chiffrées");
  await expect(notes).toHaveValue("code 4815");
  await notes.fill("code 1623");
  await page.getByRole("button", { name: "Refermer" }).click();
  await expect(notes).toHaveCount(0);
  await expect(page.locator(".task-row [title='Notes verrouillées']")).toBeVisible();
  await page.getByLabel("Mot de passe des notes").fill("faux");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "incorrect" })).toBeVisible();
  await page.getByLabel("Mot de passe des notes").fill("cheval pile agrafe");
  await page.keyboard.press("Enter");
  await expect(notes).toHaveValue("code 1623");
  // Cocher la tâche ne touche pas à ses notes ; retirer le verrou les remet en clair.
  await page.getByRole("button", { name: "Retirer le verrou" }).click();
  await expect(page.locator(".notes-lock")).toBeVisible();
  await expect(notes).toHaveValue("code 1623");
});
