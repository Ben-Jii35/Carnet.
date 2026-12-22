import { InlinePageIcon } from "../common/PageIcon";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import type { PageCheckbox } from "../../api/types";
import { useApp } from "../../stores/app";
import { Icon } from "../common/Icon";
import { t } from "../../i18n";

/** Cases à cocher non cochées écrites dans les pages, groupées par page. `onCount` reçoit leur nombre. */
export function PageCheckboxes({ onCount }: { onCount: (n: number) => void }) {
  const { openPage, fail, pages } = useApp();
  const [items, setItems] = useState<PageCheckbox[] | null>(null);
  const [justDone, setJustDone] = useState<Set<string>>(new Set());

  const load = useCallback(() => api.pageCheckboxes(false).then(setItems).catch(() => setItems([])), []);
  // Recharge quand une page change (une case cochée dans l'éditeur, par exemple).
  const stamp = pages.reduce((m, p) => Math.max(m, p.updatedAt), 0);
  useEffect(() => void load(), [load, stamp]);
  useEffect(() => {
    if (items) onCount(items.length);
  }, [items, onCount]);

  const toggle = async (c: PageCheckbox) => {
    const key = `${c.pageId}:${c.index}`;
    setJustDone((s) => new Set(s).add(key));
    try {
      await api.pageCheckboxSet(c.pageId, c.index, c.text, true);
      // Laisse voir la case cochée un instant avant qu'elle ne disparaisse.
      setTimeout(() => {
        setJustDone((s) => {
          const n = new Set(s);
          n.delete(key);
          return n;
        });
        void load();
      }, 600);
    } catch (e) {
      setJustDone((s) => {
        const n = new Set(s);
        n.delete(key);
        return n;
      });
      fail(e);
      void load();
    }
  };

  if (!items || items.length === 0) return null;
  const byPage = new Map<string, PageCheckbox[]>();
  for (const c of items) byPage.set(c.pageId, [...(byPage.get(c.pageId) ?? []), c]);

  return (
    <section className="task-group page-boxes">
      <h4 className="side-heading">
        {t("Dans tes pages")} <span className="count">{items.length}</span>
      </h4>
      {[...byPage.values()].map((list) => (
        <div key={list[0].pageId} className="page-box-group">
          <button className="page-box-title" onClick={() => openPage(list[0].pageId)} title={t("Ouvrir la page")}>
            {list[0].icon ? <InlinePageIcon icon={list[0].icon} /> : <Icon name="page" size={13} />}
            {list[0].title.trim() || t("Sans titre")}
          </button>
          {list.map((c) => {
            const done = justDone.has(`${c.pageId}:${c.index}`);
            return (
              <div key={c.index} className={`task-row${done ? " is-done" : ""}`}>
                <button
                  className={`task-check square${done ? " done" : ""}`}
                  role="checkbox"
                  aria-checked={done}
                  title={t("Cocher dans la page")}
                  disabled={done}
                  onClick={() => void toggle(c)}
                >
                  {done && <Icon name="check" size={12} />}
                </button>
                <span className="task-title">{c.text}</span>
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
