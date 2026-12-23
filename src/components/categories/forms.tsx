import { useState, type ReactNode } from "react";
import { api } from "../../api";
import type { Category, PageProperty, PagePropertyChoice, PagePropertyType } from "../../api/types";
import { t } from "../../i18n";
import { useApp } from "../../stores/app";
import { useCategories } from "../../stores/categories";
import { Icon, type IconName } from "../common/Icon";
import { allDatabasesChanged } from "../database/embedded";
import { autoColor, categoryIcon, CHOICE_COLORS, propertyColor, propertyIcon } from "./look";
import { LookPicker, LookTile } from "./LookPicker";

export const PROPERTY_TYPE_LABELS: Record<PagePropertyType, string> = {
  text: t("Texte"),
  number: t("Nombre"),
  date: "Date",
  checkbox: t("Case à cocher"),
  url: t("Lien"),
  select: t("Choix"),
};

function FormShell({ title, tile, name, onName, onBack, onSubmit, submitLabel, children }: {
  title: string;
  tile: ReactNode;
  name: string;
  onName: (n: string) => void;
  onBack?: () => void;
  onSubmit: () => Promise<void>;
  submitLabel: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="look-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !name.trim()) return;
        setBusy(true);
        await onSubmit();
        setBusy(false);
      }}
    >
      <div className="look-form-title">
        {onBack && (
          <button type="button" className="icon-btn tiny" title={t("Retour")} aria-label={t("Retour")} onClick={onBack}>
            <Icon name="chevronRight" size={13} className="flip" />
          </button>
        )}
        <strong>{title}</strong>
      </div>
      <div className="look-form-name">
        {tile}
        <input className="input" autoFocus maxLength={60} value={name} placeholder={t("Nom")} aria-label={t("Nom")} onChange={(e) => onName(e.target.value)} />
      </div>
      {children}
      <div className="look-form-foot">
        <button type="submit" className="btn primary small" disabled={busy || !name.trim()}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

/** Création ou modification d'une catégorie : nom, couleur, icône. */
export function CategoryForm({ category, initialName = "", onBack, onDone }: { category?: Category; initialName?: string; onBack?: () => void; onDone: (c: Category) => void | Promise<void> }) {
  const { categories, create, load } = useCategories();
  const fail = useApp((s) => s.fail);
  const [name, setName] = useState(category?.name ?? initialName);
  const [color, setColor] = useState<string | null>(category?.color ?? null);
  const [icon, setIcon] = useState<string | null>(category?.icon ?? null);
  const auto = { color: autoColor(categories.filter((c) => c.id !== category?.id).map((c) => c.color)), icon: categoryIcon({ name, icon: null }) };

  const submit = async () => {
    if (!category) {
      const c = await create(name.trim(), color ?? auto.color, icon);
      if (c) await onDone(c);
      return;
    }
    try {
      const c = await api.categoryUpdate(category.id, name.trim(), color ?? auto.color, icon);
      await load();
      await onDone(c);
    } catch (e) {
      fail(e);
    }
  };

  return (
    <FormShell
      title={category ? t("Modifier la catégorie") : t("Nouvelle catégorie")}
      tile={<LookTile icon={categoryIcon({ name, icon })} color={color ?? auto.color} size={32} />}
      name={name}
      onName={setName}
      onBack={onBack}
      onSubmit={submit}
      submitLabel={category ? t("Enregistrer") : t("Créer")}
    >
      <LookPicker color={color} icon={icon} auto={auto} onColor={setColor} onIcon={setIcon} />
    </FormShell>
  );
}

const newChoice = (n: number): PagePropertyChoice => ({ id: crypto.randomUUID(), name: "", color: CHOICE_COLORS[n % CHOICE_COLORS.length] });

/** Création ou modification d'une propriété : nom, type (à la création), choix, couleur, icône. */
export function PropertyForm({ property, onBack, onDone }: { property?: PageProperty; onBack?: () => void; onDone: (p: PageProperty) => void | Promise<void> }) {
  const { properties, loadProperties } = useCategories();
  const fail = useApp((s) => s.fail);
  const [name, setName] = useState(property?.name ?? "");
  const [type, setType] = useState<PagePropertyType>(property?.type ?? "select");
  const [color, setColor] = useState<string | null>(property ? propertyColor(property) : null);
  const [icon, setIcon] = useState<string | null>(property?.options.icon ?? null);
  const [choices, setChoices] = useState<PagePropertyChoice[]>(property?.options.choices ?? [newChoice(0), newChoice(1)]);
  const auto = { color: autoColor(properties.filter((p) => p.id !== property?.id).map(propertyColor)), icon: propertyIcon({ name, type }) };
  const shownIcon: IconName = propertyIcon({ name, type, options: icon ? { icon } : {} });
  const patch = (id: string, p: Partial<PagePropertyChoice>) => setChoices((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));

  const submit = async () => {
    const options: PageProperty["options"] = { ...property?.options, color: color ?? auto.color };
    if (icon) options.icon = icon;
    else delete options.icon;
    if (type === "select") options.choices = choices.filter((c) => c.name.trim()).map((c) => ({ ...c, name: c.name.trim() }));
    try {
      const p = property ? await api.pagePropertyUpdate(property.id, name.trim(), type, options) : await api.pagePropertyCreate(name.trim(), type, options);
      await loadProperties();
      if (property) allDatabasesChanged();
      await onDone(p);
    } catch (e) {
      fail(e);
    }
  };

  return (
    <FormShell
      title={property ? t("Modifier la propriété") : t("Nouvelle propriété")}
      tile={<LookTile icon={shownIcon} color={color ?? auto.color} size={32} />}
      name={name}
      onName={setName}
      onBack={onBack}
      onSubmit={submit}
      submitLabel={property ? t("Enregistrer") : t("Créer")}
    >
      {!property && (
        <label className="look-type">
          <span className="field-label">{t("Type")}</span>
          <select className="input" value={type} onChange={(e) => setType(e.target.value as PagePropertyType)}>
            {(Object.keys(PROPERTY_TYPE_LABELS) as PagePropertyType[]).map((k) => (
              <option key={k} value={k}>
                {PROPERTY_TYPE_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      {type === "select" && (
        <div className="choices">
          <span className="field-label">{t("Choix possibles")}</span>
          {choices.map((c, i) => (
            <div key={c.id} className="choice-row">
              <button
                type="button"
                className={`color-dot tag-${c.color}`}
                title={t("Changer la couleur")}
                aria-label={t("Changer la couleur")}
                onClick={() => patch(c.id, { color: CHOICE_COLORS[(CHOICE_COLORS.indexOf(c.color) + 1) % CHOICE_COLORS.length] })}
              />
              <input className="input" value={c.name} placeholder={t("Choix {0}", i + 1)} aria-label={t("Choix {0}", i + 1)} onChange={(e) => patch(c.id, { name: e.target.value })} />
              <button type="button" className="icon-btn tiny" title={t("Retirer")} aria-label={t("Retirer {0}", c.name || String(i + 1))} onClick={() => setChoices((l) => l.filter((x) => x.id !== c.id))}>
                <Icon name="close" size={11} />
              </button>
            </div>
          ))}
          <button type="button" className="ghost-action look-add" onClick={() => setChoices((l) => [...l, newChoice(l.length)])}>
            <Icon name="plus" size={12} /> {t("Choix")}
          </button>
        </div>
      )}
      <LookPicker color={color} icon={icon} auto={auto} onColor={setColor} onIcon={setIcon} />
    </FormShell>
  );
}
