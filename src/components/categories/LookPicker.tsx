import { t } from "../../i18n";
import { Icon, type IconName } from "../common/Icon";
import { LOOK_COLORS, LOOK_ICONS } from "./look";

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
  const shown = color ?? auto.color;
  return (
    <div className="look-picker" style={{ ["--cat" as string]: shown }}>
      <div className="look-head">
        <span className="field-label">{t("Couleur")}</span>
        <button type="button" className={`look-auto${color === null ? " on" : ""}`} aria-pressed={color === null} aria-label={t("Couleur automatique")} onClick={() => onColor(null)}>
          {t("Automatique")}
        </button>
      </div>
      <div className="look-colors">
        {LOOK_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={`look-color${c === color ? " on" : ""}`}
            style={{ ["--cat" as string]: c }}
            aria-label={t("Couleur {0}", c)}
            aria-pressed={c === color}
            onClick={() => onColor(c)}
          />
        ))}
      </div>
      <div className="look-head">
        <span className="field-label">{t("Icône")}</span>
        <button type="button" className={`look-auto${icon === null ? " on" : ""}`} aria-pressed={icon === null} aria-label={t("Icône automatique")} onClick={() => onIcon(null)}>
          {t("Automatique")}
        </button>
      </div>
      <div className="look-icons">
        {LOOK_ICONS.map((i) => (
          <button key={i} type="button" className={`look-icon${i === icon ? " on" : ""}`} aria-label={t("Icône {0}", i)} aria-pressed={i === icon} onClick={() => onIcon(i)}>
            <Icon name={i} size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}
