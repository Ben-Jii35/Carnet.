import { useState } from "react";
import type { Choice, Database, Property, PropertyType } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { COLORS, TYPE_LABELS } from "./logic";
import { t as tl } from "../../i18n";

const TYPES = Object.keys(TYPE_LABELS) as PropertyType[];

/** Réglages d'une propriété : nom, type, options, suppression. */
export function PropertyMenu({
  db, prop, onSave, onDelete,
}: { db: Database; prop: Property; onSave: (p: Property) => void; onDelete: () => void }) {
  const pages = useApp((s) => s.pages);
  const [name, setName] = useState(prop.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const databases = pages.filter((p) => p.kind === "database" && p.trashedAt === null);

  const save = (patch: Partial<Property>) => onSave({ ...prop, name: name.trim() || prop.name, ...patch });
  const setChoices = (choices: Choice[]) => save({ options: { ...prop.options, choices } });

  return (
    <div className="prop-menu">
      <input
        className="picker-input"
        value={name}
        autoFocus
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name !== prop.name && save({})}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <label className="field compact">
        <span>{tl("Type")}</span>
        <select value={prop.type} onChange={(e) => save({ type: e.target.value as PropertyType })}>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </label>
      {prop.type === "number" && (
        <label className="field compact">
          <span>{tl("Format")}</span>
          <select
            value={prop.options.format ?? "number"}
            onChange={(e) => save({ options: { ...prop.options, format: e.target.value as "number" } })}
          >
            <option value="number">{tl("Nombre")}</option>
            <option value="percent">{tl("Pourcentage")}</option>
            <option value="euro">{tl("Euros")}</option>
          </select>
        </label>
      )}
      {prop.type === "relation" && (
        <label className="field compact">
          <span>{tl("Base liée")}</span>
          <select
            value={prop.options.databaseId ?? ""}
            onChange={(e) => save({ options: { ...prop.options, databaseId: e.target.value || undefined } })}
          >
            <option value="">{tl("Choisir…")}</option>
            {databases.map((d) => (
              <option key={d.id} value={d.id}>
                {d.id === db.page.id ? tl("{0} (cette base)", displayTitle(d)) : displayTitle(d)}
              </option>
            ))}
          </select>
        </label>
      )}
      {prop.type === "formula" && (
        <label className="field compact">
          <span>{tl("Formule")}</span>
          <textarea
            className="textarea mono"
            rows={3}
            defaultValue={prop.options.expression ?? ""}
            placeholder={tl("prop(\"Prix\") * prop(\"Quantité\")")}
            onBlur={(e) => save({ options: { ...prop.options, expression: e.target.value } })}
          />
          <span className="muted small">
            {tl("Fonctions : prop, if, concat, round, abs, min, max, length, upper, lower, contains, today, now, dateBetween, dateAdd, year, month.")}
          </span>
        </label>
      )}
      {(prop.type === "select" || prop.type === "multi_select") && (
        <div className="choices">
          <span className="field-label">{tl("Options")}</span>
          {(prop.options.choices ?? []).map((c, _i, all) => (
            <div key={c.id} className="choice-row">
              <button
                className={`color-dot tag-${c.color}`}
                title={tl("Changer la couleur")}
                onClick={() =>
                  setChoices(all.map((x) => (x.id === c.id ? { ...x, color: COLORS[(COLORS.indexOf(x.color as never) + 1) % COLORS.length] } : x)))
                }
              />
              <input
                defaultValue={c.name}
                onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && setChoices(all.map((x) => (x.id === c.id ? { ...x, name: e.target.value.trim() } : x)))}
              />
              <button className="icon-btn small" title={tl("Supprimer l'option")} onClick={() => setChoices(all.filter((x) => x.id !== c.id))}>
                ×
              </button>
            </div>
          ))}
          <button
            className="btn small ghost"
            onClick={() => {
              const all = prop.options.choices ?? [];
              setChoices([...all, { id: crypto.randomUUID(), name: tl("Option {0}", all.length + 1), color: COLORS[all.length % COLORS.length] }]);
            }}
          >
            {tl("+ Ajouter une option")}
          </button>
        </div>
      )}
      <div className="prop-menu-footer">
        {confirmDelete ? (
          <>
            <span className="small">{tl("Supprimer la propriété et ses valeurs ?")}</span>
            <button className="btn small danger" onClick={onDelete}>
              {tl("Supprimer")}
            </button>
          </>
        ) : (
          <button className="btn small ghost danger-text" onClick={() => setConfirmDelete(true)}>
            {tl("Supprimer la propriété")}
          </button>
        )}
      </div>
    </div>
  );
}
