import { useEffect, useRef, useState } from "react";
import { EMOJI_GROUPS, isSingleEmoji, searchEmojis } from "./emojis";
import { t as tl } from "../../i18n";

/** Choix d'une icône : recherche en français, groupes, ou n'importe quel emoji collé. */
export function EmojiPicker({ onPick, onRemove, onClose }: { onPick: (e: string) => void; onRemove?: () => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest?.("[data-emoji-toggle]")) onClose();
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [onClose]);
  const found = searchEmojis(q);
  const typed = isSingleEmoji(q) ? q.trim() : null;
  const btn = (e: string) => (
    <button key={e} onClick={() => onPick(e)} title={e}>
      {e}
    </button>
  );
  return (
    <div className="emoji-picker" ref={ref}>
      <div className="emoji-top">
        <input
          className="input"
          autoFocus
          placeholder={tl("Chercher (livre, voyage…) ou coller")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "Enter" && (typed || found[0])) onPick(typed ?? found[0]);
          }}
        />
        {onRemove && (
          <button className="link-btn" onClick={onRemove}>
            {tl("Retirer")}
          </button>
        )}
      </div>
      <div className="emoji-scroll">
        {q.trim() ? (
          typed || found.length ? (
            <div className="emoji-grid-in">{[...(typed ? [typed] : []), ...found.filter((e) => e !== typed)].map(btn)}</div>
          ) : (
            <p className="muted small">{tl("Aucun emoji pour «")} {q} {tl("». Tu peux aussi en coller un.")}</p>
          )
        ) : (
          EMOJI_GROUPS.map((g) => (
            <div key={g.name}>
              <div className="emoji-group">{g.name}</div>
              <div className="emoji-grid-in">{g.items.map(([e]) => btn(e))}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
