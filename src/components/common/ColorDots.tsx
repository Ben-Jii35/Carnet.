import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
import { PICK_COLORS } from "../categories/look";

/** Pastilles de couleur, plus une couleur libre. */
export function ColorDots({ color, onColor }: { color: string | null; onColor: (c: string) => void }) {
  // La fenêtre de couleur du système envoie une valeur à chaque mouvement : on n'enregistre qu'à l'arrêt.
  const [draft, setDraft] = useState<string | null>(null);
  const latest = useRef(onColor);
  latest.current = onColor;
  useEffect(() => {
    if (!draft) return;
    const id = setTimeout(() => {
      latest.current(draft);
      setDraft(null);
    }, 200);
    return () => clearTimeout(id);
  }, [draft]);
  const custom = color !== null && !PICK_COLORS.includes(color.toLowerCase());
  return (
    <div className="look-colors">
      {PICK_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          className={`look-color${c === color?.toLowerCase() ? " on" : ""}`}
          style={{ ["--cat" as string]: c }}
          aria-label={t("Couleur {0}", c)}
          aria-pressed={c === color?.toLowerCase()}
          onClick={() => onColor(c)}
        />
      ))}
      <label className={`look-color custom${custom ? " on" : ""}`} style={custom ? { ["--cat" as string]: color } : undefined} title={t("Autre couleur…")}>
        <input type="color" aria-label={t("Autre couleur…")} value={draft ?? color ?? "#2f7fc1"} onChange={(e) => setDraft(e.target.value)} />
      </label>
    </div>
  );
}
