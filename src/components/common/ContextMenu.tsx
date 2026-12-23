import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon";

export interface MenuItem {
  icon: IconName;
  label: string;
  onClick: () => void;
  danger?: boolean;
}

/**
 * Menu contextuel. Rendu dans `document.body` : un parent avec `overflow: hidden`
 * ou `transform` (barre latérale repliée) ne peut plus le couper.
 * `alignRight` : `x` est le bord droit du menu, pour l'aligner sous un bouton.
 * `above` : sans place sous `y`, le menu s'ouvre au-dessus de cette ordonnée (ligne à garder visible).
 * `header` : contenu libre au-dessus des actions.
 */
export function ContextMenu({
  x, y, items, onClose, alignRight = false, above, header,
}: { x: number; y: number; items: MenuItem[]; onClose: () => void; alignRight?: boolean; above?: number; header?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = alignRight || x + w + 8 > window.innerWidth ? Math.max(8, Math.min(x, window.innerWidth - 8) - w) : x;
    const fits = y + h + 8 <= window.innerHeight;
    const top = fits ? y : above !== undefined && above - h >= 8 ? above - h : Math.max(8, window.innerHeight - h - 8);
    setPos({ left, top });
  }, [x, y, items.length, alignRight, above]);
  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const btns = [...(ref.current?.querySelectorAll<HTMLButtonElement>(".menu-item") ?? [])];
      if (!btns.length) return;
      e.preventDefault();
      const i = btns.indexOf(document.activeElement as HTMLButtonElement);
      const n = e.key === "ArrowDown" ? (i + 1) % btns.length : (i - 1 + btns.length) % btns.length;
      btns[n].focus();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);
  return createPortal(
    <div ref={ref} className="menu" style={pos} role="menu" onContextMenu={(e) => e.preventDefault()}>
      {header}
      {items.map((it) => (
        <button
          key={it.label}
          role="menuitem"
          className={`menu-item${it.danger ? " danger" : ""}`}
          onClick={() => {
            onClose();
            it.onClick();
          }}
        >
          <Icon name={it.icon} />
          <span className="menu-label">{it.label}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}
