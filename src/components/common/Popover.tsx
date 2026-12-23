import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Panneau flottant ancré sous un élément, fermé au clic extérieur ou avec Échap. */
export function Popover({
  anchor, onClose, children, width = 260, className = "",
}: { anchor: DOMRect; onClose: () => void; children: ReactNode; width?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: anchor.left, top: anchor.bottom + 4 });
  useLayoutEffect(() => {
    // 40 px en haut : les boutons de la fenêtre restent dégagés.
    const place = () => {
      const h = ref.current?.offsetHeight ?? 200;
      const top = anchor.bottom + 4 + h > window.innerHeight ? Math.max(40, anchor.top - h - 4) : anchor.bottom + 4;
      setPos({ left: Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8)), top });
    };
    place();
    // Le contenu peut grandir (formulaire ouvert dans le même panneau) : on le garde à l'écran.
    const ro = new ResizeObserver(place);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [anchor, width]);
  useEffect(() => {
    // Un panneau ouvert depuis celui-ci vient après lui dans la page : y cliquer ne ferme pas son parent,
    // et Échap ne ferme que le dernier ouvert.
    const nested = () => [...document.querySelectorAll(".popover")].filter((el) => ref.current && ref.current.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const down = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !nested().some((el) => el.contains(target))) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || nested().length) return;
      e.preventDefault(); // marque la touche comme utilisée : le panneau parent reste ouvert
      onClose();
    };
    const t = setTimeout(() => window.addEventListener("mousedown", down), 0);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  return createPortal(
    // Pour React, un clic ici remonte aussi à l'élément qui a ouvert le panneau (une carte du kanban s'ouvrirait).
    <div ref={ref} className={`popover ${className}`} style={{ ...pos, width }} onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      {children}
    </div>,
    document.body,
  );
}

/** Hook utilitaire : ouvre un popover sous l'élément cliqué. */
export function usePopover() {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  return {
    anchor,
    open: (e: { currentTarget: Element }) => setAnchor(e.currentTarget.getBoundingClientRect()),
    close: () => setAnchor(null),
  };
}
