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
  const sent = await page.evaluate(() => (window as unknown as { __carnetAi: { task: { messages: { role: string }[] } }[] }).__carnetAi);
  expect(sent[1].task.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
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
