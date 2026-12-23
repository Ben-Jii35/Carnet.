import { api } from "../api";
import { flushAll } from "../components/editor/autosave";
import { t } from "../i18n";
import { useApp } from "./app";
import { useCategories } from "./categories";

/** Copie une page (ou une base entière) juste à côté, et l'ouvre. */
export async function duplicatePage(id: string) {
  const { refreshPages, openPage, toast, fail } = useApp.getState();
  try {
    await flushAll();
    const p = await api.pageDuplicate(id);
    await Promise.all([refreshPages(), useCategories.getState().load()]);
    openPage(p.id);
    toast(p.kind === "database" ? t("Base de données dupliquée") : t("Page dupliquée"));
  } catch (e) {
    fail(e);
  }
}
