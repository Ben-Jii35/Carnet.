import { useEffect, useRef, useState } from "react";
import { t as tl } from "../../i18n";
import { ColorDots } from "./ColorDots";
import { EMOJI_GROUPS, isSingleEmoji, searchEmojis } from "./emojis";
import { IconGrid } from "./IconGrid";
import { searchIcons } from "./iconGroups";
import type { IconName } from "./Icon";
import { formatPageIcon, parsePageIcon } from "./iconValue";

/** Choix de l'icône d'une page : un emoji (liste, recherche ou collé) ou une icône au trait colorée. */
export function EmojiPicker({ value, onPick, onRemove, onClose }: {
  value: string | null;
  /** `keepOpen` : seule la couleur change, le sélecteur reste ouvert. */
  onPick: (icon: string, keepOpen?: boolean) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const parsed = parsePageIcon(value);
  const current = parsed && "name" in parsed ? parsed : null;
  const [tab, setTab] = useState<"emoji" | "icon">(current ? "icon" : "emoji");
  const [color, setColor] = useState<string | null>(current?.color ?? null);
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
  const pickIcon = (i: IconName) => onPick(formatPageIcon(i, color));
  const pickColor = (c: string | null) => {
    setColor(c);
    if (current) onPick(formatPageIcon(current.name, c), true);
  };
  const btn = (e: string) => (
    <button key={e} onClick={() => onPick(e)} title={e}>
      {e}
    </button>
  );
  return (
    <div className="emoji-picker" ref={ref} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="emoji-tabs">
        <button className={tab === "emoji" ? "on" : ""} aria-pressed={tab === "emoji"} onClick={() => setTab("emoji")}>
          {tl("Emojis")}
        </button>
        <button className={tab === "icon" ? "on" : ""} aria-pressed={tab === "icon"} onClick={() => setTab("icon")}>
          {tl("Icônes")}
        </button>
        {onRemove && (
          <button className="link-btn" onClick={onRemove}>
            {tl("Retirer")}
          </button>
        )}
      </div>
      <input
        key={tab}
        className="input"
        autoFocus
        placeholder={tab === "emoji" ? tl("Chercher (livre, voyage…) ou coller") : tl("Chercher une icône…")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          const icon = searchIcons(q)[0];
          if (tab === "icon") icon && pickIcon(icon);
          else if (typed || found[0]) onPick(typed ?? found[0]);
        }}
      />
      {tab === "icon" ? (
        <div style={{ ["--cat" as string]: color ?? "var(--fg-muted)" }}>
          <div className="look-head">
            <span className="field-label">{tl("Couleur")}</span>
            <button type="button" className={`look-auto${color === null ? " on" : ""}`} aria-pressed={color === null} onClick={() => pickColor(null)}>
              {tl("Sans couleur")}
            </button>
          </div>
          <ColorDots color={color} onColor={pickColor} />
          <div className={`emoji-scroll icons${color ? " tinted" : ""}`}>
            <IconGrid q={q} value={current?.name ?? null} onPick={pickIcon} />
          </div>
        </div>
      ) : (
        <div className="emoji-scroll">
          {q.trim() ? (
            typed || found.length ? (
              <div className="emoji-grid-in">{[...(typed ? [typed] : []), ...found.filter((e) => e !== typed)].map(btn)}</div>
            ) : (
              <p className="muted small">{tl("Aucun emoji pour «")} {q} {tl("». Tu peux aussi en coller un.")}</p>
            )
          ) : (
            EMOJI_GROUPS.map((g) => (
              <div key={g.name} className="emoji-section" style={{ containIntrinsicSize: `auto ${24 + Math.ceil(g.items.length / 8) * 38}px` }}>
                <div className="emoji-group">{g.name}</div>
                <div className="emoji-grid-in">{g.items.map(([e]) => btn(e))}</div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
