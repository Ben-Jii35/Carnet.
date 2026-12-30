import { useMemo, useState } from "react";
import type { Category, ItemType } from "../../api/types";
import { useCategories } from "../../stores/categories";
import { Icon } from "../common/Icon";
import { Popover, usePopover } from "../common/Popover";
import { CategoryForm } from "./forms";
import { categoryIcon } from "./look";
import { t } from "../../i18n";

/** Icône d'une catégorie, à sa couleur. */
export function CategoryIcon({ c, size = 14 }: { c: Category; size?: number }) {
  return (
    <span className="cat-icon" style={{ ["--cat" as string]: c.color }}>
      <Icon name={categoryIcon(c)} size={size} />
    </span>
  );
}

export function CategoryChip({ c, onRemove, small }: { c: Category; onRemove?: () => void; small?: boolean }) {
  return (
    <span className={`cat-chip${small ? " small" : ""}`} style={{ ["--cat" as string]: c.color }} title={c.name}>
      <CategoryIcon c={c} size={small ? 12 : 13} />
      <span className="cat-name">{c.name}</span>
      {onRemove && (
        <button
          type="button"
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
export function CategoryPicker({
  itemType, itemId, value, onChange, disabled, label = t("Catégorie"), openAt, onOpenAt,
}: {
  itemType: ItemType;
  /** Absent pour un élément pas encore créé : le parent garde le choix (`value`, `onChange`). */
  itemId?: string;
  value?: string[];
  onChange?: (ids: string[]) => void;
  disabled?: boolean;
  label?: string;
  /** Emplacement du menu quand le parent le pilote (ouverture depuis un autre bouton). */
  openAt?: DOMRect | null;
  onOpenAt?: (anchor: DOMRect | null) => void;
}) {
  const { categories, byType, setItem, create } = useCategories();
  const pop = usePopover();
  const anchor = onOpenAt ? openAt : pop.anchor;
  const open = (e: { currentTarget: Element }) => (onOpenAt ? onOpenAt(e.currentTarget.getBoundingClientRect()) : pop.open(e));
  const close = () => (onOpenAt ? onOpenAt(null) : pop.close());
  const [q, setQ] = useState("");
  // Formulaire ouvert dans le panneau : une catégorie à modifier, ou « new ».
  const [form, setForm] = useState<Category | "new" | null>(null);
  const ids = (value ?? (itemId ? byType[itemType][itemId] : null)) || [];
  const save = async (next: string[]) => (onChange ? onChange(next) : itemId ? setItem(itemType, itemId, next) : undefined);
  const selected = ids.map((id) => categories.find((c) => c.id === id)).filter(Boolean) as Category[];
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return categories.filter((c) => !n || c.name.toLowerCase().includes(n));
  }, [categories, q]);
  const exact = categories.some((c) => c.name.toLowerCase() === q.trim().toLowerCase());
  const toggle = (id: string) => save(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

  return (
    <div className="cat-picker">
      {selected.map((c) => (
        <CategoryChip key={c.id} c={c} onRemove={disabled ? undefined : () => toggle(c.id)} />
      ))}
      {!disabled && (
        <button type="button" className="ghost-action cat-add" title={selected.length ? t("Ajouter une catégorie") : undefined} aria-label={selected.length ? t("Ajouter une catégorie") : undefined} onClick={open}>
          <Icon name="plus" size={12} /> {selected.length ? "" : label}
        </button>
      )}
      {anchor && (
        <Popover anchor={anchor} onClose={() => { close(); setQ(""); setForm(null); }} width={270} className="cat-pop">
          {form ? (
            <CategoryForm
              key={form === "new" ? "new" : form.id}
              category={form === "new" ? undefined : form}
              initialName={q.trim()}
              onBack={() => setForm(null)}
              onDone={async (c) => {
                if (form === "new") await save([...ids, c.id]);
                setQ("");
                setForm(null);
              }}
            />
          ) : (
          <>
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
                if (c) await save([...ids, c.id]);
              }
              setQ("");
            }}
          />
          <div className="cat-options">
            {shown.map((c) => (
              <div key={c.id} className="cat-option">
                <label>
                  <input type="checkbox" checked={ids.includes(c.id)} onChange={() => toggle(c.id)} />
                  <CategoryChip c={c} />
                </label>
                <button className="icon-btn tiny" title={t("Couleur et icône")} aria-label={t("Modifier {0}", c.name)} onClick={() => setForm(c)}>
                  <Icon name="palette" size={13} />
                </button>
              </div>
            ))}
            {categories.length === 0 && !q && <p className="muted small pad">{t("Aucune catégorie. Tape un nom pour en créer une.")}</p>}
            {q.trim() && !exact && (
              <button
                className="cat-create"
                onClick={async () => {
                  const c = await create(q.trim());
                  if (c) await save([...ids, c.id]);
                  setQ("");
                }}
              >
                <Icon name="plus" size={12} /> {t("Créer «")} {q.trim()} »
              </button>
            )}
            <button className="cat-create muted" onClick={() => setForm("new")}>
              <Icon name="palette" size={12} /> {t("Créer avec couleur et icône…")}
            </button>
          </div>
          </>
          )}
        </Popover>
      )}
    </div>
  );
}
