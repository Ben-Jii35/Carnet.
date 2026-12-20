import { api } from "../api";
import type { PageMeta, Task } from "../api/types";
import { journalDateOf } from "../components/home/format";
import { parseLocal, startOfDay } from "../components/agenda/dates";
import { flushAll } from "../components/editor/autosave";
import { displayTitle } from "./tree";
import { isoWeek } from "./templates";
import { useApp } from "./app";
import { useAgenda } from "./agenda";

type N = Record<string, unknown>;
const text = (t: string): N => ({ type: "text", text: t });
const h = (level: number, t: string): N => ({ type: "heading", attrs: { level }, content: [text(t)] });
const p = (...content: N[]): N => (content.length ? { type: "paragraph", content } : { type: "paragraph" });
const bullets = (items: N[][]): N => ({ type: "bulletList", content: items.map((c) => ({ type: "listItem", content: [p(...c)] })) });
const link = (pg: PageMeta): N => ({ type: "pageLink", attrs: { pageId: pg.id, label: pg.title } });
const muted = (t: string): N => p({ type: "text", text: t, marks: [{ type: "italic" }] });

const DAY = 86_400_000;

export const reviewTitle = (now: Date) => `Revue de la semaine ${isoWeek(now)} (${now.getFullYear()})`;

/** Bilan des 7 derniers jours : notes du jour, pages modifiées, tâches faites et en retard. */
export function weeklyReviewDoc(now: Date, pages: PageMeta[], tasks: Task[]): N {
  const today = startOfDay(now).getTime();
  const from = today - 6 * DAY;
  const alive = pages.filter((x) => x.trashedAt === null && !x.isTemplate);
  const journals = alive
    .map((x) => ({ x, d: x.kind === "document" ? journalDateOf(x.title, now) : null }))
    .filter((j): j is { x: PageMeta; d: Date } => !!j.d && j.d.getTime() >= from && j.d.getTime() <= today)
    .sort((a, b) => a.d.getTime() - b.d.getTime());
  const journalIds = new Set(journals.map((j) => j.x.id));
  const edited = alive
    .filter((x) => x.kind !== "folder" && !journalIds.has(x.id) && x.updatedAt >= from && !x.title.startsWith("Revue de la semaine"))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 12);
  const done = tasks.filter((t) => t.done && (t.completedAt ?? 0) >= from).sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  const late = tasks.filter((t) => !t.done && t.due && parseLocal(t.due).getTime() < today);

  const content: N[] = [
    muted(`Du ${new Date(from).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} au ${now.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}.`),
    h(2, "Notes de la semaine"),
    journals.length ? bullets(journals.map((j) => [link(j.x)])) : muted("Aucune note du jour cette semaine."),
    h(2, "Pages travaillées"),
    edited.length ? bullets(edited.map((x) => [link({ ...x, title: x.title || displayTitle(x) })])) : muted("Aucune page modifiée."),
    h(2, `Tâches terminées (${done.length})`),
    done.length ? bullets(done.map((t) => [text(t.title)])) : muted("Aucune tâche terminée."),
  ];
  if (late.length) content.push(h(2, `En retard (${late.length})`), bullets(late.map((t) => [text(t.title)])));
  content.push(
    h(2, "Bilan"),
    h(3, "Ce qui a bien marché"),
    p(),
    h(3, "À améliorer"),
    p(),
    h(2, "Priorités de la semaine prochaine"),
    { type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [p()] }] },
  );
  return { type: "doc", content };
}

/** Crée (ou rouvre) la revue de la semaine, rangée dans le dossier « Journal » s'il existe. */
export async function openWeeklyReview() {
  const { pages, upsertPage, openPage, fail, refreshPages } = useApp.getState();
  try {
    await flushAll();
    const now = new Date();
    const title = reviewTitle(now);
    const existing = pages.find((x) => x.trashedAt === null && x.kind === "document" && x.title === title);
    if (existing) return openPage(existing.id);
    if (!useAgenda.getState().tasks.length) await useAgenda.getState().loadTasks();
    const folder = pages.find((x) => x.trashedAt === null && x.kind === "folder" && x.parentId === null && x.title === "Journal");
    let page = await api.pageCreate(folder?.id ?? null, title, "document");
    await api.pageSaveContent(page.id, weeklyReviewDoc(now, pages, useAgenda.getState().tasks));
    page = await api.pageSetIcon(page.id, "🗓️");
    upsertPage(page);
    void refreshPages();
    openPage(page.id);
  } catch (e) {
    fail(e);
  }
}
