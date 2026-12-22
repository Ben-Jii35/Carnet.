import { InlinePageIcon } from "../common/PageIcon";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import type { PageMeta, SearchHit } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Icon } from "../common/Icon";
import { Snippet } from "../search/SearchPalette";
import { t as tl } from "../../i18n";

/** Rétroliens de la page et mentions de son titre qui ne sont pas encore des liens. */
export function Backlinks({ pageId, title }: { pageId: string; title: string }) {
  const openPage = useApp((s) => s.openPage);
  const fail = useApp((s) => s.fail);
  const toast = useApp((s) => s.toast);
  const [links, setLinks] = useState<PageMeta[]>([]);
  const [mentions, setMentions] = useState<SearchHit[]>([]);
  const [showMentions, setShowMentions] = useState(false);

  const load = useCallback(() => {
    let alive = true;
    api.pageBacklinks(pageId).then((b) => alive && setLinks(b)).catch(() => {});
    api.pageUnlinkedMentions(pageId).then((m) => alive && setMentions(m)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [pageId]);

  // Le titre peut changer : les mentions suivent (après une courte pause de frappe).
  useEffect(() => {
    let stop = () => {};
    const t = setTimeout(() => (stop = load()), 400);
    return () => {
      clearTimeout(t);
      stop();
    };
  }, [load, title]);

  const link = async (source: string) => {
    try {
      const done = await api.pageLinkMention(source, pageId);
      toast(done ? tl("Mention transformée en lien") : tl("Mention introuvable (déjà modifiée ?)"));
      load();
    } catch (e) {
      fail(e);
    }
  };

  /** Lie la première mention dans chacune des pages listées. */
  const linkAll = async () => {
    let n = 0;
    try {
      for (const m of mentions) if (await api.pageLinkMention(m.pageId, pageId)) n++;
      toast(n ? tl("{0} mention{1} transformée{2} en lien", n, n > 1 ? "s" : "", n > 1 ? "s" : "") : tl("Aucune mention à lier"));
    } catch (e) {
      fail(e);
    }
    load();
  };

  if (!links.length && !mentions.length) return null;
  return (
    <section className="backlinks">
      {links.length > 0 && (
        <>
          <h4>{tl("Pages qui mentionnent celle-ci ·")} {links.length}</h4>
          {links.map((b) => (
            <button key={b.id} className="backlink" onClick={() => openPage(b.id)}>
              <Icon name="link" size={14} />
              <InlinePageIcon icon={b.icon} />
              {displayTitle(b)}
            </button>
          ))}
        </>
      )}
      {mentions.length > 0 && (
        <>
          <button className="backlinks-toggle" onClick={() => setShowMentions((v) => !v)}>
            <Icon name={showMentions ? "chevronDown" : "chevronRight"} size={14} />
            {tl("Mentions non liées ·")} {mentions.length}
          </button>
          {showMentions && mentions.length > 1 && (
            <button className="link-btn mention-all" onClick={() => void linkAll()} title={tl("Une mention par page devient un lien")}>
              {tl("Tout lier (")}{mentions.length} {tl("pages)")}
            </button>
          )}
          {showMentions &&
            mentions.map((m) => (
              <div key={m.pageId} className="mention-row">
                <button className="backlink" onClick={() => openPage(m.pageId)}>
                  <span className="mention-title">
                    <InlinePageIcon icon={m.icon} />
                    {m.title.trim() || tl("Sans titre")}
                  </span>
                  <Snippet text={m.snippet} />
                </button>
                <button className="btn small" onClick={() => void link(m.pageId)} title={tl("Remplacer la première mention par un lien vers cette page")}>
                  {tl("Lier")}
                </button>
              </div>
            ))}
        </>
      )}
    </section>
  );
}
