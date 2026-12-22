import { withShortcut } from "../../stores/shortcutKeys";
import type { Editor } from "@tiptap/core";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../common/Icon";
import { findKey } from "./extensions/FindReplace";
import { t } from "../../i18n";

/** Recherche à rejouer à l'ouverture d'une page (résultat « Contenu » de la palette). */
let pending: { pageId: string; query: string } | null = null;
export const setPendingFind = (pageId: string, query: string) => void (pending = { pageId, query });
export function takePendingFind(pageId: string): string | null {
  const p = pending?.pageId === pageId ? pending.query : null;
  if (p) pending = null;
  return p;
}

/** Barre « Rechercher / remplacer » de la page (Ctrl F, Ctrl H). */
export function FindBar({ editor, withReplace, onClose, initial }: { editor: Editor; withReplace: boolean; onClose: () => void; initial?: string }) {
  const [query, setQuery] = useState(() => {
    if (initial) return initial;
    const { from, to } = editor.state.selection;
    const sel = editor.state.doc.textBetween(from, to);
    return sel && sel.length < 80 && !sel.includes("\n") ? sel : "";
  });
  const [replace, setReplace] = useState("");
  const [showReplace, setShowReplace] = useState(withReplace);
  const [caseSensitive, setCase] = useState(false);
  const [, tick] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    editor.commands.setFind(query, caseSensitive);
  }, [editor, query, caseSensitive]);
  // Ouverte depuis la palette : on amène la première occurrence à l'écran.
  useEffect(() => {
    if (!initial) return;
    const id = requestAnimationFrame(() => {
      const m = findKey.getState(editor.state)?.matches[0];
      if (!m || editor.isDestroyed) return;
      const dom = editor.view.domAtPos(m.from).node;
      (dom instanceof Element ? dom : dom.parentElement)?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(id);
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const r = () => tick((x) => x + 1);
    editor.on("transaction", r);
    input.current?.select();
    return () => {
      editor.off("transaction", r);
      if (!editor.isDestroyed) editor.commands.setFind("");
    };
  }, [editor]);
  useEffect(() => setShowReplace((x) => x || withReplace), [withReplace]);

  const s = findKey.getState(editor.state);
  const count = s?.matches.length ?? 0;
  const close = () => {
    onClose();
    editor.commands.focus();
  };

  return (
    <div className="find-bar" role="search" onKeyDown={(e) => e.key === "Escape" && close()}>
      <div className="find-row">
        <Icon name="search" size={14} className="muted" />
        <input
          ref={input}
          autoFocus
          value={query}
          placeholder={t("Rechercher dans la page")}
          aria-label={t("Rechercher dans la page")}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editor.commands.findStep(e.shiftKey ? -1 : 1);
            }
          }}
        />
        <span className="find-count">{query ? (count ? `${(s?.current ?? 0) + 1}/${count}` : "0") : ""}</span>
        <button className={`icon-btn tiny${caseSensitive ? " on" : ""}`} title={t("Respecter la casse")} onClick={() => setCase((c) => !c)}>
          <span className="find-aa">{t("Aa")}</span>
        </button>
        <button className="icon-btn tiny" title={t("Précédent (Maj Entrée)")} disabled={!count} onClick={() => editor.commands.findStep(-1)}>
          <Icon name="arrowUp" size={13} />
        </button>
        <button className="icon-btn tiny" title={t("Suivant (Entrée)")} disabled={!count} onClick={() => editor.commands.findStep(1)}>
          <Icon name="arrowDown" size={13} />
        </button>
        <button className={`icon-btn tiny${showReplace ? " on" : ""}`} title={withShortcut(t("Remplacer"), "replace")} onClick={() => setShowReplace((x) => !x)}>
          <Icon name="repeat" size={13} />
        </button>
        <button className="icon-btn tiny" title={t("Fermer (Échap)")} onClick={close}>
          <Icon name="close" size={13} />
        </button>
      </div>
      {showReplace && (
        <div className="find-row">
          <Icon name="pen" size={14} className="muted" />
          <input
            value={replace}
            placeholder={t("Remplacer par")}
            aria-label={t("Remplacer par")}
            onChange={(e) => setReplace(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                editor.commands.replaceCurrent(replace);
              }
            }}
          />
          <button className="btn small" disabled={!count} onClick={() => editor.commands.replaceCurrent(replace)}>
            {t("Remplacer")}
          </button>
          <button className="btn small" disabled={!count} onClick={() => editor.commands.replaceAll(replace)}>
            {t("Tout")}
          </button>
        </div>
      )}
    </div>
  );
}
