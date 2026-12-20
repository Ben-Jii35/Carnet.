import type { Editor as CoreEditor } from "@tiptap/core";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import { useApp } from "../../stores/app";
import { journalDateOf } from "../../stores/journal";
import { displayTitle } from "../../stores/tree";
import { sameDay } from "../agenda/dates";
import { Icon } from "../common/Icon";
import { taskTexts, uncheckedTasks, type JNode } from "./carryOverTasks";
import { t } from "../../i18n";

const seenKey = (id: string) => `carnet.carry.${id}`;

/** Note du jour : propose de reprendre les cases non cochées de la note précédente. */
export function CarryOver({ pageId, day, editor }: { pageId: string; day: Date; editor: CoreEditor }) {
  const pages = useApp((s) => s.pages);
  const [offer, setOffer] = useState<{ from: string; items: JNode[] } | null>(null);

  const isToday = sameDay(day, new Date());
  // Note du jour précédente (même dossier) : recalculée seulement si l'ensemble des titres change.
  const prev = useMemo(() => {
    if (!isToday) return null;
    const me = pages.find((p) => p.id === pageId);
    let best: { id: string; title: string; d: Date } | null = null;
    for (const p of pages) {
      if (p.id === pageId || p.trashedAt !== null || p.kind !== "document" || p.parentId !== me?.parentId) continue;
      const d = journalDateOf(p.title);
      if (d && d < day && !sameDay(d, day) && (!best || d > best.d)) best = { id: p.id, title: displayTitle(p), d };
    }
    return best;
  }, [pages, pageId, day, isToday]);
  const prevId = prev?.id ?? null;
  const prevTitle = prev?.title ?? "";

  useEffect(() => {
    setOffer(null);
    if (!prevId || localStorage.getItem(seenKey(pageId))) return;
    let alive = true;
    api
      .pageGetContent(prevId)
      .then((c) => {
        if (!alive || editor.isDestroyed) return;
        const items = uncheckedTasks(c.data as JNode, taskTexts(editor.getJSON() as JNode));
        if (items.length) setOffer({ from: prevTitle, items });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pageId, prevId, prevTitle, editor]);

  if (!offer) return null;
  const close = () => {
    localStorage.setItem(seenKey(pageId), "1");
    setOffer(null);
  };
  const take = () => {
    editor
      .chain()
      .insertContentAt(editor.state.doc.content.size, { type: "taskList", content: offer.items })
      .focus("end")
      .run();
    close();
  };
  const n = offer.items.length;
  return (
    <div className="carry-over">
      <Icon name="tasks" size={15} />
      <span>
        {t(n > 1 ? "{0} cases non cochées dans « {1} »" : "{0} case non cochée dans « {1} »", n, offer.from)}
      </span>
      <button className="btn small" onClick={take}>
        {t("Reprendre ici")}
      </button>
      <button className="icon-btn" title={t("Ignorer")} aria-label={t("Ignorer")} onClick={close}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
