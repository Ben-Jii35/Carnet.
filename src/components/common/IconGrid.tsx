import { t } from "../../i18n";
import { Icon, type IconName } from "./Icon";
import { ICON_GROUPS, searchIcons } from "./iconGroups";

/** Icônes au trait par groupe, ou celles qui répondent à la recherche `q`. */
export function IconGrid({ q, value, onPick }: { q: string; value: string | null; onPick: (i: IconName) => void }) {
  const btn = (i: IconName) => (
    <button key={i} type="button" className={`look-icon${i === value ? " on" : ""}`} aria-label={t("Icône {0}", i)} aria-pressed={i === value} onClick={() => onPick(i)}>
      <Icon name={i} size={18} />
    </button>
  );
  if (q.trim()) {
    const found = searchIcons(q);
    return found.length ? <div className="look-icons">{found.map(btn)}</div> : <p className="muted small">{t("Aucune icône trouvée.")}</p>;
  }
  return ICON_GROUPS.map((g) => (
    <div key={g.name}>
      <div className="emoji-group">{g.name}</div>
      <div className="look-icons">{g.items.map(([i]) => btn(i))}</div>
    </div>
  ));
}
