import { useMemo, useState } from "react";
import type { Category, ItemType } from "../../api/types";
import { useCategories } from "../../stores/categories";
import { Icon } from "../common/Icon";
import { Popover, usePopover } from "../common/Popover";
import { t } from "../../i18n";

export function CategoryChip({ c, onRemove, small }: { c: Category; onRemove?: () => void; small?: boolean }) {
  return (
    <span className={`cat-chip${small ? " small" : ""}`} style={{ ["--cat" as string]: c.color }} title={c.name}>
      <span className="cat-dot" />
      <span className="cat-name">{c.name}</span>
      {onRemove && (
        <button
          className="cat-remove"
          aria-label={t("Retirer {0}", c.name)}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <Icon name="close" size={10} />
        </button>
      )}
    </span>
  );
}

/** Puces de catégories d'un élément (lecture seule). */
export function CategoryChips({ itemType, itemId, max = 3 }: { itemType: ItemType; itemId: string; max?: number }) {
  const { categories, byType } = useCategories();
  const ids = byType[itemType][itemId] ?? [];
  if (!ids.length) return null;
  const list = ids.map((id) => categories.find((c) => c.id === id)).filter(Boolean) as Category[];
  return (
    <span className="cat-chips">
      {list.slice(0, max).map((c) => (
        <CategoryChip key={c.id} c={c} small />
      ))}
      {list.length > max && <span className="muted small">+{list.length - max}</span>}
    </span>
  );
}

/** Choix des catégories d'un élément : puces + menu pour en ajouter ou en créer. */
export function CategoryPicker({ itemType, itemId, disabled, label = t("Catégorie") }: { itemType: ItemType; itemId: string; disabled?: boolean; label?: string }) {
  const { categories, byType, setItem, create } = useCategories();
  const pop = usePopover();
  const [q, setQ] = useState("");
  const ids = byType[itemType][itemId] ?? [];
  const selected = ids.map((id) => categories.find((c) => c.id === id)).filter(Boolean) as Category[];
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return categories.filter((c) => !n || c.name.toLowerCase().includes(n));
  }, [categories, q]);
  const exact = categories.some((c) => c.name.toLowerCase() === q.trim().toLowerCase());
  const toggle = (id: string) => setItem(itemType, itemId, ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

  return (
    <div className="cat-picker">
      {selected.map((c) => (
        <CategoryChip key={c.id} c={c} onRemove={disabled ? undefined : () => toggle(c.id)} />
      ))}
      {!disabled && (
        <button className="ghost-action cat-add" onClick={pop.open}>
          <Icon name="plus" size={12} /> {selected.length ? "" : label}
        </button>
      )}
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={() => { pop.close(); setQ(""); }} width={240} className="cat-pop">
          <input
            className="input"
            autoFocus
            placeholder={t("Chercher ou créer…")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key !== "Enter") return;
              if (shown.length === 1 && q.trim()) toggle(shown[0].id);
              else if (q.trim() && !exact) {
                const c = await create(q.trim());
                if (c) await setItem(itemType, itemId, [...ids, c.id]);
              }
              setQ("");
            }}
          />
          <div className="cat-options">
            {shown.map((c) => (
              <label key={c.id} className="cat-option">
                <input type="checkbox" checked={ids.includes(c.id)} onChange={() => toggle(c.id)} />
                <CategoryChip c={c} small />
              </label>
            ))}
            {categories.length === 0 && !q && <p className="muted small pad">{t("Aucune catégorie. Tape un nom pour en créer une.")}</p>}
            {q.trim() && !exact && (
              <button
                className="cat-create"
                onClick={async () => {
                  const c = await create(q.trim());
                  if (c) await setItem(itemType, itemId, [...ids, c.id]);
                  setQ("");
                }}
              >
                <Icon name="plus" size={12} /> {t("Créer «")} {q.trim()} »
              </button>
            )}
          </div>
        </Popover>
      )}
    </div>
  );
}
