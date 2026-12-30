import { useState } from "react";
import type { Database, Property, Row } from "../../api/types";
import { plural, t } from "../../i18n";
import { Icon } from "../common/Icon";
import { Popover, usePopover } from "../common/Popover";
import { Cell } from "./Cells";
import { isComputed } from "./logic";
import { bulkValues, commonValue } from "./selection";

interface Props {
  db: Database;
  rows: Row[];
  titles: Map<string, string>;
  onValues: (prop: Property, values: Record<string, unknown>) => void;
  onPropertyChange: (p: Property, undoText?: string) => void;
  onTrash: () => void;
  onClear: () => void;
}

/** Actions sur les lignes cochées : changer une propriété, mettre à la corbeille. */
export function SelectionBar({ db, rows, titles, onValues, onPropertyChange, onTrash, onClear }: Props) {
  const pop = usePopover();
  const editable = db.properties.filter((p) => !isComputed(p) && p.type !== "file");
  return (
    <div className="selection-bar" role="toolbar" aria-label={t("Lignes sélectionnées")}>
      <strong>{plural(rows.length, "{0} sélectionnée", "{0} sélectionnées")}</strong>
      {editable.length > 0 && (
        <button className="btn small" onClick={pop.open}>
          <Icon name="rename" size={14} /> {t("Modifier")}
        </button>
      )}
      <button className="btn small danger-text" onClick={onTrash}>
        <Icon name="trash" size={14} /> {t("Mettre à la corbeille")}
      </button>
      <button className="icon-btn small" title={t("Désélectionner (Échap)")} aria-label={t("Désélectionner")} onClick={onClear}>
        <Icon name="close" size={14} />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={320}>
          <div className="bulk-edit">
            {editable.map((p) => (
              <BulkField key={p.id} p={p} db={db} rows={rows} titles={titles} onValues={onValues} onPropertyChange={onPropertyChange} />
            ))}
          </div>
        </Popover>
      )}
    </div>
  );
}

function BulkField({ p, db, rows, titles, onValues, onPropertyChange }: { p: Property } & Omit<Props, "onTrash" | "onClear">) {
  // Une ligne fictive qui porte la valeur commune : la cellule habituelle sert à la modifier.
  const row: Row = { page: rows[0].page, values: { [p.id]: commonValue(rows, p) } };
  const common = row.values[p.id];
  const differ = (common === undefined || (Array.isArray(common) && !common.length)) && rows.some((r) => r.values[p.id] != null);
  const [picker, setPicker] = useState(0);
  return (
    <div className="bulk-field">
      <span className="field-label">{p.name}</span>
      <Cell key={picker} db={db} prop={p} row={row} titles={titles} emptyLabel={differ ? t("Valeurs différentes") : undefined} onChange={(v) => onValues(p, bulkValues(rows, p, v))} onPropertyChange={onPropertyChange} />
      <button
        className="icon-btn small"
        title={t("Vider {0}", p.name)}
        aria-label={t("Vider {0}", p.name)}
        onClick={() => {
          setPicker(picker + 1);
          onValues(p, bulkValues(rows, p, null));
        }}
      >
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}
