import type { PageMeta } from "../api/types";
import { displayTitle } from "./tree";
import { t } from "../i18n";

const safe = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/\.+$/, "").trim() || t("Sans titre");

/**
 * Chemins des fichiers d'export : un dossier devient un répertoire, une page avec des
 * sous-pages donne `Page.md` et un répertoire `Page/`. Les homonymes reçoivent « (2) », « (3) »…
 */
export function exportPaths(pages: PageMeta[]): Map<string, string> {
  const live = pages.filter((p) => p.trashedAt === null);
  const byParent = new Map<string | null, PageMeta[]>();
  for (const p of live) {
    const k = live.some((x) => x.id === p.parentId) ? p.parentId : null;
    byParent.set(k, [...(byParent.get(k) ?? []), p]);
  }
  const out = new Map<string, string>();
  const walk = (parent: string | null, dir: string) => {
    const kids = (byParent.get(parent) ?? []).sort((a, b) => a.position - b.position);
    const used = new Map<string, number>();
    for (const p of kids) {
      const base = safe(displayTitle(p));
      const n = (used.get(base.toLowerCase()) ?? 0) + 1;
      used.set(base.toLowerCase(), n);
      const name = n > 1 ? `${base} (${n})` : base;
      out.set(p.id, `${dir}${name}`);
      walk(p.id, `${dir}${name}/`);
    }
  };
  walk(null, "");
  return out;
}
