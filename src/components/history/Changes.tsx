import { useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { plural, t } from "../../i18n";
import { cellText } from "../database/logic";
import { asDatabase, diffLines, isChanged, linesOf, type DatabaseState } from "./diff";

/** Contenu d'aujourd'hui, dans la forme des versions gardées. */
async function current(page: PageMeta): Promise<unknown> {
  if (page.kind !== "database") return (await api.pageGetContent(page.id)).data;
  const db = await api.dbGet(page.id);
  return { properties: db.properties, views: db.views, rows: db.rows.map((r) => ({ id: r.page.id, title: r.page.title, position: r.page.position, values: r.values })).sort((a, b) => a.position - b.position) } satisfies DatabaseState;
}

const useTitles = () => {
  const pages = useApp((s) => s.pages);
  return useMemo(() => new Map(pages.map((p) => [p.id, displayTitle(p)])), [pages]);
};

/** Lignes de contexte gardées autour d'un changement. */
const AROUND = 2;

/** De la version choisie à la page d'aujourd'hui : ce qui a été ajouté, et ce qui a été retiré. */
export function Changes({ page, data }: { page: PageMeta; data: unknown }) {
  const titles = useTitles();
  const fail = useApp((s) => s.fail);
  const [now, setNow] = useState<unknown>(undefined);
  useEffect(() => {
    let alive = true;
    current(page).then((c) => alive && setNow(c)).catch(fail);
    return () => {
      alive = false;
    };
  }, [page, fail]);
  const lines = useMemo(() => (now === undefined ? null : diffLines(linesOf(page.kind, data, titles) ?? [], linesOf(page.kind, now, titles) ?? [])), [page.kind, data, now, titles]);
  if (!lines) return <p className="muted">{t("Chargement…")}</p>;
  if (!lines.some(isChanged)) return <p className="muted">{t("Aucune différence de texte avec la page d'aujourd'hui.")}</p>;

  const near = lines.map((_, i) => lines.slice(Math.max(0, i - AROUND), i + AROUND + 1).some(isChanged));
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    if (!near[i]) {
      const from = i;
      while (i + 1 < lines.length && !near[i + 1]) i++;
      rows.push(
        <p key={from} className="diff-gap">
          {plural(i - from + 1, "{0} ligne inchangée", "{0} lignes inchangées")}
        </p>,
      );
      continue;
    }
    const l = lines[i];
    rows.push(
      <p key={i} className={`diff-line${l.change ? ` ${l.change}` : ""}`}>
        {l.pieces.map((x, k) => (x.change === "add" ? <ins key={k}>{x.text}</ins> : x.change === "del" ? <del key={k}>{x.text}</del> : <span key={k}>{x.text}</span>))}
      </p>,
    );
  }
  return (
    <div className="diff">
      <p className="muted small">
        {t("Depuis cette version :")} <ins>{t("ajouté")}</ins> <del>{t("retiré")}</del>
      </p>
      {rows}
    </div>
  );
}

const SHOWN = 200;

/** Une base telle qu'elle était : son tableau, sans filtre ni tri. */
export function DatabasePreview({ data }: { data: unknown }) {
  const titles = useTitles();
  const db = useMemo(() => asDatabase(data as DatabaseState), [data]);
  const stored = db.properties.filter((p) => !["reverse", "rollup", "created", "modified"].includes(p.type));
  return (
    <div className="editor readonly db-version">
      <table>
        <thead>
          <tr>
            <th>{t("Nom")}</th>
            {stored.map((p) => (
              <th key={p.id}>{p.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {db.rows.slice(0, SHOWN).map((r) => (
            <tr key={r.page.id}>
              <td>{displayTitle(r.page)}</td>
              {stored.map((p) => (
                <td key={p.id}>{cellText(db, r, p, titles)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {db.rows.length > SHOWN && <p className="muted small">{plural(db.rows.length - SHOWN, "et {0} autre fiche", "et {0} autres fiches")}</p>}
    </div>
  );
}
