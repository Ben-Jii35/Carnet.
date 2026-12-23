import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { t } from "../../i18n";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ title, children, onClose, className = "" }: { title: string; children: ReactNode; onClose: () => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Un panneau ouvert par-dessus (choix de catégorie…) prend Échap pour lui.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".popover") && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Accessibilité : le focus entre dans la fenêtre, y reste (Tab), et revient où il était à la fermeture.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    // La fenêtre elle-même (pas son premier bouton : la touche Entrée qui l'a ouverte l'activerait).
    if (el && !el.contains(document.activeElement)) el.focus();
    return () => {
      if (before && document.contains(before)) before.focus();
    };
  }, []);
  const trap = (e: ReactKeyboardEvent) => {
    if (e.key !== "Tab" || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div ref={box} className={`modal ${className}`.trimEnd()} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={trap} onMouseDown={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Confirm(props: {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal title={props.title} onClose={props.onCancel}>
      <div className="modal-body">{props.message}</div>
      <div className="row end">
        <button className="btn ghost" onClick={props.onCancel}>
          {t("Annuler")}
        </button>
        <button className={`btn ${props.danger ? "danger" : "primary"}`} onClick={props.onConfirm} autoFocus>
          {props.confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
