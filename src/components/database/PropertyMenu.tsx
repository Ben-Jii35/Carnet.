import { useState } from "react";
import type { Choice, Database, Property, PropertyType } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { FormulaEditor } from "./FormulaEditor";
import type { MenuItem } from "../common/ContextMenu";
import { Icon } from "../common/Icon";
import { Popover } from "../common/Popover";
import { ChoiceColors } from "./Choices";
import { defaultRollup } from "./links";
import { ReverseToggle, RollupSettings } from "./LinkSettings";
import { ADDABLE, newChoice, TYPE_LABELS } from "./logic";
import { t as tl } from "../../i18n";


/** Réglages d'une propriété : nom, type, options, suppression. `actions` : ce qui ne touche que la vue (tri, place, masquage). */
export function PropertyMenu({
  db, prop, titles, actions, onSave, onDelete,
}: { db: Database; prop: Property; titles: Map<string, string>; actions: MenuItem[]; onSave: (p: Property) => void; onDelete: () => void }) {
  const pages = useApp((s) => s.pages);
  const [name, setName] = useState(prop.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [coloring, setColoring] = useState<{ id: string; anchor: DOMRect } | null>(null);
  const colored = prop.options.choices?.find((c) => c.id === coloring?.id);
  const databases = pages.filter((p) => p.kind === "database" && p.trashedAt === null);

  const save = (patch: Partial<Property>) => onSave({ ...prop, name: name.trim() || prop.name, ...patch });
  const setChoices = (choices: Choice[]) => save({ options: { ...prop.options, choices } });

  return (
    <div className="prop-menu">
      <input
        className="picker-input"
        value={name}
        aria-label={tl("Nom de la propriété")}
        autoFocus
        onFocus={(e) => e.target.select()}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name !== prop.name && save({})}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <div className="prop-menu-row">
        <label className="field compact">
          <span>{tl("Type")}</span>
          <select
            value={prop.type}
            disabled={prop.type === "reverse"}
            onChange={(e) => save({ type: e.target.value as PropertyType, ...(e.target.value === "rollup" && { options: defaultRollup(db) }) })}
          >
            {(prop.type === "reverse" ? [prop.type] : ADDABLE).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        {(prop.type === "number" || prop.type === "formula") && (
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
      </div>
      <div className="prop-actions">
        {actions.map((a) => (
          <button key={a.label} className="tool-btn" onClick={a.onClick}>
            <Icon name={a.icon} size={14} /> {a.label}
          </button>
        ))}
      </div>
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
      {prop.type === "relation" && <ReverseToggle db={db} prop={prop} />}
      {prop.type === "reverse" && <p className="muted small">{tl("Suit la relation de « {0} » : modifier un côté met l'autre à jour.", displayTitle(pages.find((p) => p.id === prop.options.databaseId)))}</p>}
      {prop.type === "rollup" && <RollupSettings db={db} prop={prop} titles={titles} onSave={(options) => save({ options })} />}
      {prop.type === "formula" && (
        <FormulaEditor db={db} prop={prop} titles={titles} onSave={(expression) => save({ options: { ...prop.options, expression } })} />
      )}
      {(prop.type === "select" || prop.type === "multi_select") && (
        <div className="choices">
          <span className="field-label">{tl("Options")}</span>
          {(prop.options.choices ?? []).map((c, _i, all) => (
            <div key={c.id} className="choice-row">
              <button
                className={`color-dot tag-${c.color}`}
                title={tl("Changer la couleur")}
                aria-label={`${tl("Changer la couleur")} ${c.name}`}
                onClick={(e) => setColoring({ id: c.id, anchor: e.currentTarget.getBoundingClientRect() })}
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
              setChoices([...all, newChoice(tl("Option {0}", all.length + 1), all)]);
            }}
          >
            {tl("+ Ajouter une option")}
          </button>
          {coloring && colored && (
            <Popover anchor={coloring.anchor} onClose={() => setColoring(null)} width={230}>
              <ChoiceColors
                color={colored.color}
                onColor={(color) => {
                  setColoring(null);
                  setChoices((prop.options.choices ?? []).map((x) => (x.id === colored.id ? { ...x, color } : x)));
                }}
              />
            </Popover>
          )}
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
