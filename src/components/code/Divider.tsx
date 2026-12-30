import { useRef, type PointerEvent } from "react";

/** Séparation que l'on tire pour changer la largeur d'un panneau ; double clic : largeur de départ. */
export function Divider({ label, value, min, max, onDrag, onReset, unit, reverse }: { label: string; /** Le panneau mesuré est à droite : aller à gauche l'agrandit. */ reverse?: boolean; value: number; min: number; max: number; onDrag: (value: number) => void; onReset: () => void; unit: (e: PointerEvent, start: { x: number; value: number }) => number }) {
  const start = useRef<{ x: number; value: number } | null>(null);
  const clamp = (n: number) => Math.round(Math.max(min, Math.min(max, n)));
  return (
    <div
      className="code-divider"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={(e) => {
        // Le pointeur reste à la séparation, même au-dessus de l'aperçu.
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, value };
      }}
      onPointerMove={(e) => start.current && onDrag(clamp(unit(e, start.current)))}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        onDrag(clamp(value + ((e.key === "ArrowRight") !== !!reverse ? 1 : -1) * Math.max(1, (max - min) / 20)));
      }}
    />
  );
}
