import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
 */
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = x + w + 8 > window.innerWidth ? Math.max(8, x - w) : x;
    const top = y + h + 8 > window.innerHeight ? Math.max(8, window.innerHeight - h - 8) : y;
    setPos({ left, top });
  }, [x, y, items.length]);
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
