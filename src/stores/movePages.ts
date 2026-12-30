import { api } from "../api";
import type { PageMeta } from "../api/types";
import { t } from "../i18n";
import { useApp } from "./app";
import { inLockedBox } from "./locks";
import { displayTitle } from "./tree";

const childrenOf = (pages: PageMeta[], parent: string | null) =>
  pages.filter((p) => p.parentId === parent && p.trashedAt === null).sort((a, b) => a.position - b.position).map((p) => p.id);

/** Range `ids` dans `parent`, dans cet ordre, devant la page `before` (ou à la fin). */
async function place(ids: string[], parent: string | null, before: string | null) {
  const rest = childrenOf(useApp.getState().pages, parent).filter((id) => !ids.includes(id));
  // Une page qui arrive dans un dossier verrouillé y est chiffrée : ses dernières frappes partent avant.
  if (inLockedBox(useApp.getState().pages, parent)) await (await import("../components/editor/autosave")).flushAll();
  const at = before === null ? -1 : rest.indexOf(before);
  const order = at < 0 ? [...rest, ...ids] : [...rest.slice(0, at), ...ids, ...rest.slice(at)];
  for (const id of ids) await api.pageMove(id, parent, Number.MAX_SAFE_INTEGER);
  if (order.length > 1) await api.pageReorder(parent, order);
}

/** Déplace une ou plusieurs pages, avec « Annuler ». */
export async function movePages(ids: string[], parent: string | null, before: string | null = null) {
  const { pages, refreshPages, toast, fail } = useApp.getState();
  const moved = pages.filter((p) => ids.includes(p.id));
  const elsewhere = moved.some((p) => p.parentId !== parent);
  // Ordre d'origine de chaque dossier touché, pour tout remettre en place.
  const origins = [...new Set(moved.map((p) => p.parentId))].map((from) => ({
    from,
    ids: moved.filter((p) => p.parentId === from).map((p) => p.id),
    order: childrenOf(pages, from),
  }));
  try {
    await place(ids, parent, before);
    await refreshPages();
    if (!elsewhere) return; // simple changement d'ordre
    const target = parent ? `« ${displayTitle(pages.find((p) => p.id === parent))} »` : t("la racine");
    toast(ids.length > 1 ? t("{0} pages déplacées vers {1}", ids.length, target) : t("Déplacée vers {0}", target), "info", {
      label: t("Annuler"),
      run: () =>
        void (async () => {
          for (const o of origins) {
            for (const id of o.ids) await api.pageMove(id, o.from, Number.MAX_SAFE_INTEGER);
            if (o.order.length > 1) await api.pageReorder(o.from, o.order);
          }
          await refreshPages();
        })().catch(fail),
    });
  } catch (e) {
    fail(e);
    await refreshPages();
  }
}
