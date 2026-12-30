import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import type { PageMeta } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { t } from "../../i18n";
import { fold } from "../common/fold";
import { Icon, kindIcon } from "../common/Icon";
import { InlinePageIcon } from "../common/PageIcon";
import { askText } from "../common/prompt";

export type PickKind = "database" | "drawing" | "mindmap";
const TEXTS: Record<PickKind, { ask: string; create: string }> = {
  database: { ask: t("Quelle base afficher ?"), create: t("Nouvelle base de données") },
  drawing: { ask: t("Quel dessin afficher ?"), create: t("Nouveau dessin") },
  mindmap: { ask: t("Quelle carte mentale afficher ?"), create: t("Nouvelle carte mentale") },
};

/** Bloc encore vide : choisir une base, un dessin ou une carte du coffre, ou en créer. */
export function BlockPicker({ kind, onPick, onCancel, parentId }: { kind: PickKind; onPick: (page: PageMeta, created: boolean) => void; onCancel: () => void; parentId: string | null }) {
  const pages = useApp((s) => s.pages);
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const texts = TEXTS[kind];
  // Après l'éditeur, qui reprend le curseur en insérant le bloc.
  useEffect(() => {
    const timer = setTimeout(() => input.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, []);
  const found = useMemo(() => {
    const q = fold(query.trim());
    return pages
      .filter((p) => p.kind === kind && p.trashedAt === null && !p.isTemplate && fold(displayTitle(p)).includes(q))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [pages, query, kind]);
  const create = async () => {
    const title = await askText({ title: texts.create, label: t("Nom"), initial: query.trim(), confirmLabel: t("Créer") });
    if (title === null) return;
    const { upsertPage, fail } = useApp.getState();
    try {
      const page = kind === "database" ? (await api.dbCreate(parentId, title.trim())).page : await api.pageCreate(parentId, title.trim(), kind);
      upsertPage(page);
      onPick(page, true);
    } catch (e) {
      fail(e);
    }
  };
  return (
    <div className="db-picker">
      <input
        ref={input}
        className="input"
        placeholder={texts.ask}
        aria-label={texts.ask}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          else if (e.key === "Enter") {
            e.preventDefault();
            if (found.length) onPick(found[0], false);
            else void create();
          }
        }}
      />
      <div className="db-picker-list">
        {found.map((p) => (
          <button key={p.id} className="picker-row" onClick={() => onPick(p, false)}>
            <span>
              {p.icon ? <InlinePageIcon icon={p.icon} /> : <Icon name={kindIcon(kind)} size={14} />} {displayTitle(p)}
            </span>
          </button>
        ))}
        <button className="picker-row" onClick={() => void create()}>
          <span>
            <Icon name="plus" size={14} /> {texts.create}
          </span>
        </button>
      </div>
    </div>
  );
}
