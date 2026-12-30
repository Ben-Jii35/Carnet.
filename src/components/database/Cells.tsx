import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useRef, useState } from "react";
import { api } from "../../api";
import type { Choice, Database, Property, Row } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { Popover, usePopover } from "../common/Popover";
import { Icon } from "../common/Icon";
import { ChoiceEditor } from "./Choices";
import { FileChips, FilePicker } from "./Files";
import { linkedIds, rollupResult } from "./links";
import { formatScalar, formulaResult, newChoice, scalar, withChoice } from "./logic";
import { t } from "../../i18n";

export function Tag({ choice }: { choice?: Choice }) {
  if (!choice) return null;
  return <span className={`tag tag-${choice.color}`}>{choice.name}</span>;
}

interface CellProps {
  db: Database;
  prop: Property;
  row: Row;
  titles: Map<string, string>;
  onChange: (value: unknown) => void;
  /** `undoText` : message affiché avec un bouton « Annuler ». */
  onPropertyChange: (p: Property, undoText?: string) => void;
  compact?: boolean;
  /** Texte d'une cellule sans valeur (« Vide » par défaut). */
  emptyLabel?: string;
}

/** Affiche et édite la valeur d'une propriété pour une ligne. */
export function Cell(props: CellProps) {
  const { prop, row, db, titles, onChange } = props;
  const raw = row.values[prop.id];
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  const pop = usePopover();
  /** Cellule d'où le clavier a ouvert la liste : il y revient à la fermeture. */
  const back = useRef<HTMLElement | null>(null);

  switch (prop.type) {
    case "checkbox":
      return (
        <input
          type="checkbox"
          className="cell-check"
          checked={raw === true}
          onChange={(e) => onChange(e.target.checked || null)}
          onClick={(e) => e.stopPropagation()}
        />
      );
    case "formula": {
      const r = formulaResult(db, row, prop, titles);
      if ("error" in r)
        return (
          <span className="cell-text formula-error" title={r.error}>
            {t("Erreur")}
          </span>
        );
      return <span className={`cell-text formula${typeof r.value === "number" ? " muted-num" : ""}`}>{formatScalar(prop, r.value)}</span>;
    }
    case "rollup":
      return <span className="cell-text formula muted-num">{rollupResult(db, row, prop, titles).text}</span>;
    case "created":
    case "modified":
      return <span className="cell-text formula">{formatScalar(prop, scalar(db, row, prop, titles))}</span>;
    case "select":
    case "multi_select":
    case "relation":
    case "reverse":
    case "file":
      return (
        <>
          <button
            className="cell-btn"
            onClick={(e) => {
              e.stopPropagation();
              const at = document.activeElement as HTMLElement | null;
              back.current = at?.dataset?.cell ? at : null;
              pop.open(e);
            }}
          >
            <CellChips {...props} />
          </button>
          {pop.anchor && (
            <Popover
              anchor={pop.anchor}
              onClose={() => {
                pop.close();
                back.current?.focus({ preventScroll: true });
              }}
              width={260}
            >
              {prop.type === "relation" || prop.type === "reverse" ? <RelationPicker {...props} /> : prop.type === "file" ? <FilePicker raw={raw} onChange={onChange} /> : <ChoicePicker {...props} />}
            </Popover>
          )}
        </>
      );
  }

  if (editing) {
    const type = prop.type === "number" ? "number" : prop.type === "date" ? "date" : "text";
    const commit = (val: string) => {
      setEditing(false);
      if (prop.type === "number") onChange(val === "" ? null : Number(val));
      else onChange(val.trim() === "" ? null : val);
    };
    return (
      <input
        className="cell-input"
        autoFocus
        type={type}
        step="any"
        defaultValue={raw === undefined || raw === null ? "" : String(raw)}
        onClick={(e) => e.stopPropagation()}
        onBlur={(e) => (cancelled.current ? setEditing(false) : commit(e.target.value))}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== "Escape") return;
          const input = e.target as HTMLInputElement;
          cancelled.current = e.key === "Escape";
          // Dans un tableau, le clavier reste sur la cellule : les flèches passent aux voisines.
          const td = input.closest<HTMLElement>("td[data-cell]");
          if (td) td.focus({ preventScroll: true });
          else if (e.key === "Enter") commit(input.value);
          else setEditing(false);
        }}
      />
    );
  }
  const text = formatScalar(prop, scalar(db, row, prop, titles));
  return (
    <span
      className={`cell-text${prop.type === "number" ? " num" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        cancelled.current = false;
        setEditing(true);
      }}
    >
      {prop.type === "url" && typeof raw === "string" ? (
        <a
          href={raw}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openUrl(raw).catch(useApp.getState().fail);
          }}
        >
          {raw.replace(/^https?:\/\//, "")}
        </a>
      ) : (
        text || <span className="placeholder">{props.compact ? "" : (props.emptyLabel ?? t("Vide"))}</span>
      )}
    </span>
  );
}

function CellChips({ db, prop, row, titles, emptyLabel }: CellProps) {
  const raw = row.values[prop.id];
  if (prop.type === "file") return <FileChips raw={raw} empty={emptyLabel ?? t("Vide")} />;
  const ids = prop.type === "reverse" ? linkedIds(db, row, prop) : Array.isArray(raw) ? raw : raw ? [raw] : [];
  if (!ids.length) return <span className="placeholder">{emptyLabel ?? t("Vide")}</span>;
  if (prop.type === "relation" || prop.type === "reverse")
    return (
      <span className="chips">
        {ids.map((id) => (
          <span key={String(id)} className="rel-chip">
            {titles.get(String(id)) ?? "?"}
          </span>
        ))}
      </span>
    );
  return (
    <span className="chips">
      {ids.map((id) => (
        <Tag key={String(id)} choice={prop.options.choices?.find((c) => c.id === id)} />
      ))}
    </span>
  );
}

function ChoicePicker({ prop, row, onChange, onPropertyChange }: CellProps) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ id: string; anchor: DOMRect } | null>(null);
  const raw = row.values[prop.id];
  const multi = prop.type === "multi_select";
  const selected = new Set(Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : []);
  const choices = prop.options.choices ?? [];
  const shown = choices.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => {
    if (multi) {
      const next = selected.has(id) ? [...selected].filter((x) => x !== id) : [...selected, id];
      onChange(next.length ? next : null);
    } else onChange(selected.has(id) ? null : id);
  };
  const create = () => {
    const name = q.trim();
    if (!name) return;
    const c = newChoice(name, choices);
    onPropertyChange({ ...prop, options: { ...prop.options, choices: [...choices, c] } });
    toggle(c.id);
    setQ("");
  };
  const edited = choices.find((c) => c.id === editing?.id);
  const closeEditor = useCallback(() => setEditing(null), []);
  return (
    <div className="picker">
      <input
        autoFocus
        className="picker-input"
        placeholder={t("Chercher ou créer une option…")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            if (shown.length === 1 && shown[0].name.toLowerCase() === q.trim().toLowerCase()) toggle(shown[0].id);
            else create();
          }
        }}
      />
      {shown.map((c) => (
        <div
          key={c.id}
          className="picker-line"
          onContextMenu={(e) => {
            e.preventDefault();
            setEditing({ id: c.id, anchor: new DOMRect(e.clientX, e.clientY) });
          }}
        >
          <button className={`picker-row${selected.has(c.id) ? " on" : ""}`} onClick={() => toggle(c.id)}>
            <Tag choice={c} />
            {selected.has(c.id) && <span className="check-mark">✓</span>}
          </button>
          <button
            className="icon-btn small"
            title={t("Couleur, nom, suppression")}
            aria-label={t("Modifier l'option {0}", c.name)}
            onClick={(e) => setEditing({ id: c.id, anchor: e.currentTarget.getBoundingClientRect() })}
          >
            <Icon name="more" size={15} />
          </button>
        </div>
      ))}
      {edited && editing && (
        <Popover anchor={editing.anchor} onClose={closeEditor} width={230}>
          <ChoiceEditor
            choice={edited}
            deleteLabel={t("Supprimer l'option")}
            onSave={(c) => onPropertyChange(withChoice(prop, c.id, c))}
            onDelete={() => {
              setEditing(null);
              onPropertyChange(withChoice(prop, edited.id, null), t("Option « {0} » supprimée", edited.name));
            }}
          />
        </Popover>
      )}
      {q.trim() && !choices.some((c) => c.name.toLowerCase() === q.trim().toLowerCase()) && (
        <button className="picker-row" onClick={create}>
          {t("Créer")} <Tag choice={newChoice(q.trim(), choices)} />
        </button>
      )}
    </div>
  );
}

function RelationPicker({ db, prop, row, onChange }: CellProps) {
  const pages = useApp((s) => s.pages);
  const [q, setQ] = useState("");
  const selected = new Set(linkedIds(db, row, prop));
  if (!prop.options.databaseId) return <p className="muted small pad">{t("Choisis la base liée dans les réglages de la propriété.")}</p>;
  const candidates = pages
    .filter((p) => p.parentId === prop.options.databaseId && p.trashedAt === null && !p.isTemplate)
    .filter((p) => displayTitle(p).toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => {
    const next = selected.has(id) ? [...selected].filter((x) => x !== id) : [...selected, id];
    onChange(next.length ? next : null);
  };
  return (
    <div className="picker">
      <input autoFocus className="picker-input" placeholder={t("Chercher une page…")} value={q} onChange={(e) => setQ(e.target.value)} />
      {candidates.length === 0 && <p className="muted small pad">{t("Aucune ligne dans la base liée.")}</p>}
      {candidates.map((p) => (
        <button key={p.id} className={`picker-row${selected.has(p.id) ? " on" : ""}`} onClick={() => toggle(p.id)}>
          <span>{displayTitle(p)}</span>
          {selected.has(p.id) && <span className="check-mark">✓</span>}
        </button>
      ))}
    </div>
  );
}

/** Enregistre une valeur et met à jour l'état local sans tout recharger. */
export async function saveValue(setDb: (f: (d: Database) => Database) => void, row: Row, prop: Property, value: unknown) {
  const old = row.values[prop.id];
  const withValue = (d: Database, value: unknown): Database => ({
    ...d,
    rows: d.rows.map((r) => {
      if (r.page.id !== row.page.id) return r;
      const values = { ...r.values };
      if (value === null || value === undefined) delete values[prop.id];
      else values[prop.id] = value;
      return { ...r, values };
    }),
  });
  setDb((d) => withValue(d, value));
  try {
    await api.dbSetValue(row.page.id, prop.id, value);
  } catch (e) {
    setDb((d) => withValue(d, old));
    useApp.getState().fail(e);
  }
}
