import { useEffect, useState } from "react";
import { api } from "../../api";
import type { Category, PageProperty, PagePropertyType } from "../../api/types";
import { useApp } from "../../stores/app";
import { CATEGORY_COLORS, useCategories } from "../../stores/categories";
import { Icon } from "../common/Icon";
import { Confirm } from "../common/Modal";
import { askText } from "../common/prompt";
import { PROPERTY_TYPE_LABELS } from "./PageProps";
import { t as tl } from "../../i18n";

const plural = (n: number, s: string) => `${n} ${tl(s)}${n > 1 ? "s" : ""}`;

function CategoryRow({ c }: { c: Category }) {
  const { load } = useCategories();
  const fail = useApp((s) => s.fail);
  const [name, setName] = useState(c.name);
  const [colors, setColors] = useState(false);
  const [del, setDel] = useState(false);
  useEffect(() => setName(c.name), [c.name]);
  const save = (n: string, color: string) => api.categoryUpdate(c.id, n, color).then(load).catch((e) => { setName(c.name); fail(e); });
  return (
    <div className="set-item">
      <div className="set-row">
        <button className="cat-swatch-btn" style={{ ["--cat" as string]: c.color }} title={tl("Couleur")} onClick={() => setColors((x) => !x)} />
        <input className="input grow" value={name} aria-label={tl("Nom de la catégorie")} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== c.name && save(name, c.color)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        <span className="muted small set-usage">
          {[c.pages && plural(c.pages, "page"), c.tasks && plural(c.tasks, "tâche"), c.events && plural(c.events, "événement")].filter(Boolean).join(" · ") || tl("inutilisée")}
        </span>
        <button className="icon-btn tiny" title={tl("Supprimer")} onClick={() => setDel(true)}>
          <Icon name="trash" size={13} />
        </button>
      </div>
      {colors && (
        <div className="swatches">
          {CATEGORY_COLORS.map((col) => (
            <button key={col} className={`cal-swatch big${col === c.color ? " on" : ""}`} style={{ ["--cal" as string]: col }} aria-label={tl("Couleur {0}", col)} onClick={() => { setColors(false); save(c.name, col); }} />
          ))}
        </div>
      )}
      {del && (
        <Confirm
          title={tl("Supprimer la catégorie")}
          message={<p>{tl("« {0} » sera retirée de tous les éléments. Les pages, tâches et événements restent.", c.name)}</p>}
          confirmLabel={tl("Supprimer")}
          danger
          onCancel={() => setDel(false)}
          onConfirm={() => { setDel(false); api.categoryDelete(c.id).then(load).catch(fail); }}
        />
      )}
    </div>
  );
}

function PropertyRow({ p }: { p: PageProperty }) {
  const { loadProperties } = useCategories();
  const fail = useApp((s) => s.fail);
  const [name, setName] = useState(p.name);
  const [del, setDel] = useState(false);
  const [retype, setRetype] = useState<PagePropertyType | null>(null);
  useEffect(() => setName(p.name), [p.name]);
  const save = (n: string, t: PagePropertyType, options = p.options) => api.pagePropertyUpdate(p.id, n, t, options).then(loadProperties).catch((e) => { setName(p.name); fail(e); });
  const choices = p.options.choices ?? [];
  return (
    <div className="set-item">
      <div className="set-row">
        <input className="input grow" value={name} aria-label={tl("Nom de la propriété")} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== p.name && save(name, p.type)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        <select className="input" value={p.type} aria-label={tl("Type")} onChange={(e) => (p.used ? setRetype(e.target.value as PagePropertyType) : save(p.name, e.target.value as PagePropertyType))}>
          {(Object.keys(PROPERTY_TYPE_LABELS) as PagePropertyType[]).map((t) => (
            <option key={t} value={t}>
              {PROPERTY_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <span className="muted small set-usage">{p.used ? plural(p.used, "page") : tl("inutilisée")}</span>
        <button className="icon-btn tiny" title={tl("Supprimer")} onClick={() => setDel(true)}>
          <Icon name="trash" size={13} />
        </button>
      </div>
      {p.type === "select" && (
        <div className="set-choices">
          {choices.map((c) => (
            <span key={c.id} className={`tag tag-${c.color}`}>
              {c.name}
              <button
                className="cat-remove"
                aria-label={tl("Retirer {0}", c.name)}
                onClick={() => save(p.name, p.type, { choices: choices.filter((x) => x.id !== c.id) })}
              >
                <Icon name="close" size={10} />
              </button>
            </span>
          ))}
          <button
            className="ghost-action"
            onClick={async () => {
              const n = await askText({ title: tl("Nouveau choix"), label: tl("Nom"), confirmLabel: tl("Ajouter") });
              if (n?.trim()) save(p.name, p.type, { choices: [...choices, { id: crypto.randomUUID(), name: n.trim(), color: ["gray", "blue", "green", "orange", "purple", "pink", "red", "yellow"][choices.length % 8] }] });
            }}
          >
            <Icon name="plus" size={12} /> {tl("Choix")}
          </button>
        </div>
      )}
      {retype && (
        <Confirm
          title={tl("Changer le type")}
          message={<p>{tl("Les valeurs qui ne peuvent pas devenir « {0} » seront effacées sur les {1} page(s) concernée(s).", PROPERTY_TYPE_LABELS[retype].toLowerCase(), p.used)}</p>}
          confirmLabel={tl("Changer")}
          onCancel={() => setRetype(null)}
          onConfirm={() => { const t = retype; setRetype(null); save(p.name, t); }}
        />
      )}
      {del && (
        <Confirm
          title={tl("Supprimer la propriété")}
          message={<p>{tl("« {0} » et ses valeurs seront retirées de {1}.", p.name, plural(p.used, "page"))}</p>}
          confirmLabel={tl("Supprimer")}
          danger
          onCancel={() => setDel(false)}
          onConfirm={() => { setDel(false); api.pagePropertyDelete(p.id).then(loadProperties).catch(fail); }}
        />
      )}
    </div>
  );
}

export function CategoriesSettings() {
  const { categories, properties, load, loadProperties, create } = useCategories();
  const fail = useApp((s) => s.fail);
  useEffect(() => {
    load();
    loadProperties();
  }, [load, loadProperties]);
  return (
    <>
      <section className="card">
        <h3>{tl("Catégories")}</h3>
        <p className="muted small">{tl("Des étiquettes de couleur pour classer pages, tâches et événements. Elles sont exportées dans les fichiers .ics.")}</p>
        {categories.map((c) => (
          <CategoryRow key={c.id} c={c} />
        ))}
        <div className="row">
          <button
            className="btn small"
            onClick={async () => {
              const n = await askText({ title: tl("Nouvelle catégorie"), label: tl("Nom"), confirmLabel: tl("Créer") });
              if (n?.trim()) create(n.trim());
            }}
          >
            <Icon name="plus" size={13} /> {tl("Nouvelle catégorie")}
          </button>
        </div>
      </section>
      <section className="card">
        <h3>{tl("Propriétés des pages")}</h3>
        <p className="muted small">{tl("Champs libres utilisables sur n'importe quelle page (auteur, statut, échéance…). Les bases de données gardent leurs propres colonnes.")}</p>
        {properties.length === 0 && <p className="muted small">{tl("Aucune propriété pour l'instant.")}</p>}
        {properties.map((p) => (
          <PropertyRow key={p.id} p={p} />
        ))}
        <div className="row">
          <select
            className="input"
            value=""
            aria-label={tl("Nouvelle propriété")}
            onChange={async (e) => {
              const t = e.target.value as PagePropertyType;
              if (!t) return;
              const n = await askText({ title: tl("Nouvelle propriété ({0})", PROPERTY_TYPE_LABELS[t].toLowerCase()), label: tl("Nom"), confirmLabel: tl("Créer") });
              if (!n?.trim()) return;
              await api.pagePropertyCreate(n.trim(), t, t === "select" ? { choices: [] } : {}).catch(fail);
              loadProperties();
            }}
          >
            <option value="">{tl("+ Nouvelle propriété…")}</option>
            {(Object.keys(PROPERTY_TYPE_LABELS) as PagePropertyType[]).map((t) => (
              <option key={t} value={t}>
                {PROPERTY_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
      </section>
    </>
  );
}
