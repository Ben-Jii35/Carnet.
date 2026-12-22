import { useState } from "react";
import { t } from "../../i18n";
import { Icon, type IconName } from "../common/Icon";
import { ColorDots } from "../common/ColorDots";
import { IconGrid } from "../common/IconGrid";

/** Icône sur fond teinté, à la couleur d'une catégorie ou d'une propriété. */
export function LookTile({ icon, color, size = 22 }: { icon: IconName; color: string; size?: number }) {
  return (
    <span className="look-tile" style={{ ["--cat" as string]: color, width: size, height: size }}>
      <Icon name={icon} size={Math.round(size * 0.64)} />
    </span>
  );
}

/**
 * Choix de la couleur et de l'icône. `null` = automatique : la couleur la moins utilisée,
 * l'icône déduite du nom (`auto` montre le résultat).
 */
export function LookPicker({ color, icon, auto, onColor, onIcon }: {
  color: string | null;
  icon: string | null;
  auto: { color: string; icon: IconName };
  onColor: (c: string | null) => void;
  onIcon: (i: IconName | null) => void;
}) {
  const [q, setQ] = useState("");
  const shown = color ?? auto.color;
  return (
    <div className="look-picker" style={{ ["--cat" as string]: shown }}>
      <div className="look-head">
        <span className="field-label">{t("Couleur")}</span>
        <button type="button" className={`look-auto${color === null ? " on" : ""}`} aria-pressed={color === null} aria-label={t("Couleur automatique")} onClick={() => onColor(null)}>
          {t("Automatique")}
        </button>
      </div>
      <ColorDots color={color} onColor={onColor} />
      <div className="look-head">
        <span className="field-label">{t("Icône")}</span>
        <button type="button" className={`look-auto${icon === null ? " on" : ""}`} aria-pressed={icon === null} aria-label={t("Icône automatique")} onClick={() => onIcon(null)}>
          {t("Automatique")}
        </button>
      </div>
      <input className="input" placeholder={t("Chercher une icône…")} aria-label={t("Chercher une icône…")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
      <div className="look-scroll">
        <IconGrid q={q} value={icon} onPick={onIcon} />
      </div>
    </div>
  );
}
