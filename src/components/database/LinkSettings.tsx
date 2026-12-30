// Réglages des colonnes qui lient deux bases : montrer la relation des deux côtés, choisir un calcul.
import { useEffect, useState } from "react";
import { api } from "../../api";
import type { Database, Property, PropertyOptions } from "../../api/types";
import { useApp } from "../../stores/app";
import { displayTitle } from "../../stores/tree";
import { t } from "../../i18n";
import { databaseChanged } from "./embedded";
import { linkedDb, linkProps, reverseName, rollupOf, rollupTargets } from "./links";
import { findProperty } from "./logic";
import { TOTAL_LABELS, totalKinds } from "./totals";

/** Case « Afficher aussi dans … » : ajoute à la base liée la colonne qui montre les fiches d'ici. */
export function ReverseToggle({ db, prop }: { db: Database; prop: Property }) {
  const { pages, fail } = useApp();
  const target = prop.options.databaseId;
  const [other, setOther] = useState<Property[] | null>(null);
  useEffect(() => {
    let alive = true;
    setOther(null);
    if (target) api.dbGet(target).then((d) => alive && setOther(d.properties)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [target]);
  if (!target || !other) return null;
  const mirror = other.find((p) => p.type === "reverse" && p.options.propertyId === prop.id);
  const toggle = async () => {
    try {
      if (mirror) {
        // Rien n'est perdu : cette colonne ne fait que lire la relation.
        await api.dbDeleteProperty(mirror.id);
        setOther(other.filter((p) => p !== mirror));
      } else {
        const base = reverseName(displayTitle(db.page));
        let name = base;
        for (let i = 2; findProperty({ ...db, properties: other }, name); i++) name = `${base} ${i}`;
        setOther([...other, await api.dbAddProperty(target, name, "reverse", { databaseId: db.page.id, propertyId: prop.id })]);
      }
      databaseChanged(target, () => {});
    } catch (e) {
      fail(e);
    }
  };
  return (
    <label className="check small">
      <input type="checkbox" checked={!!mirror} onChange={() => void toggle()} />
      {t("Afficher aussi dans « {0} »", displayTitle(pages.find((p) => p.id === target)))}
    </label>
  );
}

/** Calcul sur les fiches liées : par quelle relation, sur quelle colonne, et lequel. */
export function RollupSettings({ db, prop, titles, onSave }: { db: Database; prop: Property; titles: Map<string, string>; onSave: (o: PropertyOptions) => void }) {
  const relations = linkProps(db);
  if (!relations.length) return <p className="muted small">{t("Ajoute d'abord une colonne Relation vers une autre base.")}</p>;
  const current = rollupOf(db, prop, titles);
  const relation = current?.relation ?? relations[0];
  const target = current?.target ?? linkedDb(db, relation.options.databaseId);
  /** Le résultat s'écrit comme la colonne calculée (euros, pourcentage). */
  const save = (o: PropertyOptions) => {
    const column = rollupTargets(target).find((p) => p.id === o.propertyId);
    const kind = column && totalKinds(target!, column, titles).find((k) => k === o.total);
    onSave({ ...o, format: kind?.endsWith("Pct") ? "percent" : column?.options.format });
  };
  const kinds = target && current?.column ? totalKinds(target, current.column, titles) : [];
  return (
    <>
      <label className="field compact">
        <span>{t("Relation")}</span>
        <select value={relation.id} onChange={(e) => onSave({ relationId: e.target.value })}>
          {relations.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field compact">
        <span>{t("Colonne")}</span>
        <select
          value={current?.column?.id ?? ""}
          onChange={(e) => {
            const column = rollupTargets(target).find((p) => p.id === e.target.value);
            save({ relationId: relation.id, propertyId: column?.id, total: column && totalKinds(target!, column, titles)[0] });
          }}
        >
          <option value="">{t("Nombre de fiches")}</option>
          {rollupTargets(target).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {kinds.length > 0 && (
        <label className="field compact">
          <span>{t("Calcul")}</span>
          <select value={current!.total} onChange={(e) => save({ ...prop.options, relationId: relation.id, total: e.target.value })}>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {TOTAL_LABELS[k].label}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
