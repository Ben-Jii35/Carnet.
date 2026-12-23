import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Choice } from "../../api/types";
import { t } from "../../i18n";
import { Icon } from "../common/Icon";
import { COLOR_LABELS, COLORS } from "./logic";

/** Les couleurs possibles d'une option, à choisir d'un clic. */
export function ChoiceColors({ color, onColor }: { color: string; onColor: (c: string) => void }) {
  return (
    <div className="choice-colors" role="group" aria-label={t("Couleur")}>
      {COLORS.map((c) => (
        <button key={c} className={`color-dot tag-${c}${c === color ? " on" : ""}`} title={COLOR_LABELS[c]} aria-label={COLOR_LABELS[c]} aria-pressed={c === color} onClick={() => onColor(c)} />
      ))}
    </div>
  );
}

/** Nom, couleur et suppression d'une option de sélection (une colonne du kanban). */
export function ChoiceEditor({ choice, deleteLabel, onSave, onDelete, children }: {
  choice: Choice;
  deleteLabel: string;
  onSave: (c: Choice) => void;
  onDelete: () => void;
  /** Autres actions, entre la couleur et la suppression. */
  children?: ReactNode;
}) {
  const [name, setName] = useState(choice.name);
  const commit = () => {
    if (name.trim() && name.trim() !== choice.name) onSave({ ...choice, name: name.trim() });
  };
  // Un clic à côté ferme le panneau avant que le champ perde le focus : le nom saisi est gardé quand même.
  const latest = useRef(commit);
  latest.current = commit;
  useEffect(() => () => latest.current(), []);
  return (
    <div className="choice-editor">
      <input
        className="picker-input"
        aria-label={t("Nom")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      <ChoiceColors color={choice.color} onColor={(color) => onSave({ ...choice, name: name.trim() || choice.name, color })} />
      {children && <div>{children}</div>}
      <button
        className="menu-item danger"
        role="menuitem"
        onClick={() => {
          latest.current = () => {};
          onDelete();
        }}
      >
        <Icon name="trash" />
        <span className="menu-label">{deleteLabel}</span>
      </button>
    </div>
  );
}
