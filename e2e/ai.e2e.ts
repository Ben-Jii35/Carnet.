import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openApp } from "./helpers";

async function write(page: Page) {
  await page.keyboard.press("Control+n");
  await page.locator(".page-title").first().fill("Voyage");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toBeFocused();
  await page.keyboard.type("Partir a Rome");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Garder ce bloc");
}
const ask = async (page: Page, text: string) => {
  await page.getByLabel("Message à l'assistant").fill(text);
  await page.keyboard.press("Enter");
};

test("assistant : la conversation modifie la page, Annuler rétablit tout", async ({ page }) => {
  await openApp(page, {
    aiReplies: [
      'J\'ai corrigé et ajouté un budget.\n<edit op="text" block="1"><find>a Rome</find><put>à Rome</put></edit>\n<edit op="insert" after="2">## Budget\n\n| Poste | Prix |\n| --- | --- |\n| Train | 120 |</edit>\n<edit op="title">Voyage à Rome</edit>',
      "Le train coûte 120.",
    ],
  });
  await write(page);
  await page.keyboard.press("Control+j");
  await ask(page, "Corrige et ajoute un budget");
  const doc = page.locator(".ProseMirror");
  await expect(doc).toContainText("Partir à Rome");
  await expect(doc.locator("h2")).toHaveText("Budget");
  await expect(doc.locator("table")).toContainText("Train");
  await expect(doc).toContainText("Garder ce bloc");
  await expect(page.locator(".page-title").first()).toHaveValue("Voyage à Rome");
  const panel = page.locator(".ai-panel");
  await expect(panel).toContainText("3 modifications faites");
  await expect(panel).not.toContainText("<edit");
  const axe = await new AxeBuilder({ page }).include(".ai-panel").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  await panel.getByRole("button", { name: "Annuler" }).click();
  await expect(doc.locator("table")).toHaveCount(0);
  await expect(doc).toContainText("Partir a Rome");
  await expect(page.locator(".page-title").first()).toHaveValue("Voyage");

  // Simple question : la page ne bouge pas, et l'échange précédent est transmis.
  const before = await doc.innerHTML();
  await ask(page, "Combien coûte le train ?");
  await expect(panel).toContainText("Le train coûte 120.");
  expect(await doc.innerHTML()).toBe(before);
  const sent = await page.evaluate(() => (window as unknown as { __carnetAi: { messages: { role: string }[] }[] }).__carnetAi);
  expect(sent[1].messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
});

test("assistant : une réponse coupée ne touche pas à la page", async ({ page }) => {
  await openApp(page, { aiReplies: ['Je réécris.\n<edit op="delete" block="1"/>\n<edit op="replace" block="2">Début'] });
  await write(page);
  await page.keyboard.press("Control+j");
  await ask(page, "Réécris tout");
  await expect(page.locator(".ai-panel")).toContainText("La réponse a été coupée");
  await expect(page.locator(".ProseMirror")).toContainText("Partir a Rome");
});

const release = (page: Page) => page.evaluate(() => (window as unknown as { __carnetAiRelease: () => void }).__carnetAiRelease());

test("assistant : la demande continue quand on change de page, et modifie la bonne", async ({ page }) => {
  await openApp(page, { pages: 3, aiHold: true, aiReplies: ['C\'est corrigé.\n<edit op="text" block="1"><find>a Rome</find><put>à Rome</put></edit>', "Deuxième réponse."] });
  await write(page);
  await page.keyboard.press("Control+j");
  await ask(page, "Corrige");
  const pill = page.locator(".ai-job");
  await expect(page.locator(".ai-panel").getByRole("button", { name: "Arrêter" })).toBeVisible();
  await expect(pill).toHaveCount(0);

  // Autre page : la demande est signalée et n'est pas interrompue.
  await page.locator(".sidebar").getByText("Page 0", { exact: true }).first().click();
  await expect(page.locator(".ProseMirror")).toContainText("Note 0");
  await expect(pill).toContainText("L'IA travaille sur « Voyage »");
  if (process.env.SHOT_BG) await page.screenshot({ path: `${process.env.SHOT_BG}-1.png` });
  await release(page);
  await expect(pill).toContainText("Réponse prête : « Voyage »");
  await expect(page.locator(".ProseMirror")).not.toContainText("Rome");
  const axe = await new AxeBuilder({ page }).include(".ai-activity").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  if (process.env.SHOT_BG) await page.screenshot({ path: `${process.env.SHOT_BG}-2.png` });

  // Un clic ramène à la page et à la réponse.
  await pill.getByRole("button", { name: "Réponse prête" }).click();
  const doc = page.locator(".ProseMirror");
  await expect(doc).toContainText("Partir à Rome");
  await expect(doc).toContainText("Garder ce bloc");
  await expect(page.locator(".ai-panel")).toContainText("1 modification faite");
  await expect(pill).toHaveCount(0);
  if (process.env.SHOT_BG) await page.screenshot({ path: `${process.env.SHOT_BG}-3.png` });
  await page.locator(".ai-panel").getByRole("button", { name: "Annuler" }).click();
  await expect(doc).toContainText("Partir a Rome");

  // Panneau fermé pendant la réponse, puis arrêt depuis l'indicateur.
  await ask(page, "Encore");
  await page.keyboard.press("Control+j");
  await expect(page.locator(".ai-panel")).toHaveCount(0);
  await pill.getByRole("button", { name: "Arrêter" }).click();
  await expect(pill).toHaveCount(0);
  await page.keyboard.press("Control+j");
  await expect(page.locator(".ai-panel")).toContainText("Réponse arrêtée.");
});

const panel = (page: Page) => page.locator(".ai-panel");

test("assistant : modifie une base, Annuler et Ctrl Z la rétablissent", async ({ page }) => {
  await openApp(page, {
    rows: 3,
    aiReplies: [
      'C\'est fait.\n<edit op="add-row">[{"title":"Avion","Prix":250,"Ville":"Rome"}]</edit><edit op="row" row="1">{"Prix":42}</edit><edit op="add-column">{"name":"Double","type":"formula","formula":"[Prix] * 2"}</edit>',
      '<edit op="delete-row" row="1-3"/>',
    ],
  });
  await page.locator(".sidebar").getByText("Grosse base").click();
  await page.keyboard.press("Control+j");
  await expect(panel(page).getByRole("button", { name: "Cette base", exact: true })).toHaveAttribute("aria-pressed", "true");
  await ask(page, "Ajoute l'avion");
  const db = page.locator(".database");
  await expect(db).toContainText("Avion");
  await expect(db).toContainText("500");
  await expect(db).toContainText("84");
  await expect(panel(page)).toContainText("3 modifications faites");
  if (process.env.SHOT_ALL) await page.screenshot({ path: `${process.env.SHOT_ALL}/base.png` });
  await panel(page).getByRole("button", { name: "Annuler" }).click();
  await expect(db).not.toContainText("Avion");
  await expect(db).not.toContainText("Double");
  await ask(page, "Vide la base");
  await expect(db).not.toContainText("Ligne 1");
  await db.click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect(db).toContainText("Ligne 1");
});

test("assistant : crée puis complète une carte mentale et un dessin", async ({ page }) => {
  await openApp(page, {
    aiReplies: [
      'Voilà.<edit op="create" kind="mindmap" title="Rome">- Rome\n  - Visites\n  - Budget</edit><edit op="create" kind="drawing" title="Processus">[{"id":"a","type":"rectangle","x":0,"y":0,"width":200,"height":80,"text":"Début"},{"id":"b","type":"diamond","x":400,"y":-20,"width":220,"height":120,"text":"Valide ?"},{"type":"arrow","from":"a","to":"b","text":"puis"}]</edit>',
      'Ajouté.<edit op="add" node="2">- Colisée\n- Forum</edit>',
      'Ajouté.<edit op="add">[{"id":"c","type":"ellipse","x":800,"y":0,"width":180,"height":80,"text":"Terminé","background":"#b2f2bb"},{"type":"arrow","from":2,"to":"c"}]</edit><edit op="change" shape="1">{"text":"Départ"}</edit>',
    ],
  });
  await write(page);
  await page.keyboard.press("Control+j");
  await panel(page).getByRole("button", { name: "Nouvelle page" }).click();
  if (process.env.SHOT_ALL) await page.screenshot({ path: `${process.env.SHOT_ALL}/nouvelle.png` });
  await ask(page, "Une carte et un schéma");
  await expect(panel(page)).toContainText("2 pages créées");
  const sent = () => page.evaluate(() => (window as unknown as { __carnetAi: { scope: string; pages: string[] }[] }).__carnetAi.at(-1)!);
  expect(await sent()).toMatchObject({ scope: "new" });
  expect((await sent()).pages).toHaveLength(1);
  if (process.env.SHOT_ALL) await page.screenshot({ path: `${process.env.SHOT_ALL}/creees.png` });

  await panel(page).getByRole("button", { name: "Ouvrir « Rome »" }).click();
  const map = page.locator(".mindmap");
  await expect(map).toContainText("Visites");
  await page.keyboard.press("Control+j");
  await ask(page, "Complète les visites");
  await expect(map).toContainText("Colisée");
  if (process.env.SHOT_ALL) await page.screenshot({ path: `${process.env.SHOT_ALL}/carte.png` });
  await panel(page).getByRole("button", { name: "Annuler" }).click();
  await expect(map).not.toContainText("Colisée");

  // La conversation est restée sur la page de départ.
  await page.locator(".sidebar").getByText("Voyage").click();
  await page.keyboard.press("Control+j");
  await panel(page).getByRole("button", { name: "Ouvrir « Processus »" }).click();
  await expect(page.locator(".excalidraw canvas").first()).toBeVisible();
  await page.keyboard.press("Control+j");
  await ask(page, "Ajoute la fin");
  await expect(panel(page)).toContainText("3 modifications faites");
  const texts = () =>
    page.evaluate(async () => {
      const core = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a?: object) => Promise<unknown> } }).__TAURI_INTERNALS__;
      const list = (await core.invoke("pages_list")) as { id: string; title: string }[];
      const c = (await core.invoke("page_get_content", { id: list.find((p) => p.title === "Processus")!.id })) as { data: { elements: { text?: string; isDeleted?: boolean }[] } };
      return c.data.elements.filter((e) => !e.isDeleted && e.text).map((e) => e.text!.replace(/\s+/g, " ")).sort();
    });
  await expect.poll(texts).toEqual(["Départ", "Terminé", "Valide ?", "puis"]);
  await page.waitForTimeout(400);
  if (process.env.SHOT_ALL) await page.screenshot({ path: `${process.env.SHOT_ALL}/dessin.png` });
  await panel(page).getByRole("button", { name: "Annuler" }).click();
  await expect(panel(page)).toContainText("Modifications annulées.");
  await expect.poll(texts).toEqual(["Début", "Valide ?", "puis"]);
});

test("assistant : tout le carnet modifie une page fermée et la signale", async ({ page }) => {
  await openApp(page, { pages: 3, aiReplies: ['Corrigé.<edit op="replace" page="2" block="1">Note sur les ruches.</edit>'] });
  await page.locator(".sidebar").getByText("Page 0", { exact: true }).first().click();
  await expect(page.locator(".ProseMirror")).toContainText("Note 0");
  await page.keyboard.press("Control+j");
  await panel(page).getByRole("button", { name: "Tout le carnet" }).click();
  await expect(panel(page)).toContainText("jamais les pages verrouillées");
  await ask(page, "Parle des ruches");
  await expect(page.locator(".ProseMirror")).toContainText("Note 0");
  if (process.env.SHOT_ALL) await page.screenshot({ path: `${process.env.SHOT_ALL}/carnet.png` });
  const axe = await new AxeBuilder({ page }).include(".ai-panel").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await panel(page).getByRole("button", { name: "Voir « Page 1 »" }).click();
  await expect(page.locator(".ProseMirror")).toContainText("Note sur les ruches.");
});
