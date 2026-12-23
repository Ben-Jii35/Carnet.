import { useEffect, useState } from "react";
import { api } from "../../api";
import type { Category, PageProperty, PagePropertyType } from "../../api/types";
import { useApp } from "../../stores/app";
import { useCategories } from "../../stores/categories";
import { Icon } from "../common/Icon";
import { Confirm } from "../common/Modal";
import { Popover, usePopover } from "../common/Popover";
import { CategoryForm, PROPERTY_TYPE_LABELS, PropertyForm } from "./forms";
import { categoryIcon, propertyColor, propertyIcon } from "./look";
import { LookTile } from "./LookPicker";
import { plural, t as tl } from "../../i18n";

const count = (n: number, s: string) => `${n} ${tl(s)}${n > 1 ? "s" : ""}`;

function CategoryRow({ c }: { c: Category }) {
  const { load } = useCategories();
  const fail = useApp((s) => s.fail);
  const [name, setName] = useState(c.name);
  const look = usePopover();
  const [del, setDel] = useState(false);
  useEffect(() => setName(c.name), [c.name]);
  const save = (n: string, color: string) => api.categoryUpdate(c.id, n, color, c.icon).then(load).catch((e) => { setName(c.name); fail(e); });
  return (
    <div className="set-item">
      <div className="set-row">
        <button className="look-btn" title={tl("Couleur et icône")} aria-label={tl("Modifier {0}", c.name)} onClick={look.open}>
          <LookTile icon={categoryIcon(c)} color={c.color} size={28} />
        </button>
        <input className="input grow" value={name} aria-label={tl("Nom de la catégorie")} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== c.name && save(name, c.color)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        <span className="muted small set-usage">
          {[c.pages && count(c.pages, "page"), c.tasks && count(c.tasks, "tâche"), c.events && count(c.events, "événement")].filter(Boolean).join(" · ") || tl("inutilisée")}
        </span>
        <button className="icon-btn tiny" title={tl("Supprimer")} onClick={() => setDel(true)}>
          <Icon name="trash" size={13} />
        </button>
      </div>
      {look.anchor && (
        <Popover anchor={look.anchor} onClose={look.close} width={270} className="cat-pop">
          <CategoryForm category={c} onDone={look.close} />
        </Popover>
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
  const look = usePopover();
  const [retype, setRetype] = useState<PagePropertyType | null>(null);
  useEffect(() => setName(p.name), [p.name]);
  const save = (n: string, t: PagePropertyType, options = p.options) => api.pagePropertyUpdate(p.id, n, t, options).then(loadProperties).catch((e) => { setName(p.name); fail(e); });
  const choices = p.options.choices ?? [];
  return (
    <div className="set-item">
      <div className="set-row">
        <button className="look-btn" title={tl("Couleur et icône")} aria-label={tl("Modifier {0}", p.name)} onClick={look.open}>
          <LookTile icon={propertyIcon(p)} color={propertyColor(p)} size={28} />
        </button>
        <input className="input grow" value={name} aria-label={tl("Nom de la propriété")} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== p.name && save(name, p.type)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        <select className="input" value={p.type} aria-label={tl("Type")} onChange={(e) => (p.used ? setRetype(e.target.value as PagePropertyType) : save(p.name, e.target.value as PagePropertyType))}>
          {(Object.keys(PROPERTY_TYPE_LABELS) as PagePropertyType[]).map((t) => (
            <option key={t} value={t}>
              {PROPERTY_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <span className="muted small set-usage">{p.used ? count(p.used, "page") : tl("inutilisée")}</span>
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
                onClick={() => save(p.name, p.type, { ...p.options, choices: choices.filter((x) => x.id !== c.id) })}
              >
                <Icon name="close" size={10} />
              </button>
            </span>
          ))}
          <button
            className="ghost-action"
            onClick={look.open}
          >
            <Icon name="pen" size={12} /> {tl("Modifier les choix…")}
          </button>
          {!!p.missing?.length && (
            <button className="ghost-action" onClick={() => api.pagePropertyPush(p.id).then(loadProperties).catch(fail)}>
              <Icon name="plus" size={12} /> {tl("Ajouter à mes bases : {0}", p.missing.join(", "))}
            </button>
          )}
        </div>
      )}
      {look.anchor && (
        <Popover anchor={look.anchor} onClose={look.close} width={270} className="cat-pop">
          <PropertyForm property={p} onDone={look.close} />
        </Popover>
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
          message={<p>{tl("« {0} » et ses valeurs seront retirées de {1}.", p.name, count(p.used, "page"))}</p>}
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
  const { categories, properties, load, loadProperties, addClassics } = useCategories();
  const newCat = usePopover();
  const newProp = usePopover();
  const [classicsMsg, setClassicsMsg] = useState("");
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
          <button className="btn small" onClick={newCat.open}>
            <Icon name="plus" size={13} /> {tl("Nouvelle catégorie")}
          </button>
          {newCat.anchor && (
            <Popover anchor={newCat.anchor} onClose={newCat.close} width={270} className="cat-pop">
              <CategoryForm onDone={newCat.close} />
            </Popover>
          )}
        </div>
      </section>
      <section className="card">
        <h3>{tl("Propriétés des pages")}</h3>
        <p className="muted small">{tl("Champs libres utilisables sur n'importe quelle page (auteur, statut, échéance…). Un choix ajouté, renommé ou recoloré ici suit dans les colonnes du même nom de tes bases de données et Kanban. Un choix retiré ici y reste.")}</p>
        {properties.length === 0 && <p className="muted small">{tl("Aucune propriété pour l'instant.")}</p>}
        {properties.map((p) => (
          <PropertyRow key={p.id} p={p} />
        ))}
        <div className="row">
          <button className="btn small" onClick={newProp.open}>
            <Icon name="plus" size={13} /> {tl("Nouvelle propriété")}
          </button>
          {newProp.anchor && (
            <Popover anchor={newProp.anchor} onClose={newProp.close} width={270} className="cat-pop">
              <PropertyForm onDone={newProp.close} />
            </Popover>
          )}
        </div>
      </section>
      <section className="card">
        <h3>{tl("Classiques")}</h3>
        <p className="muted small">{tl("Travail, Perso, Projets… et Statut, Priorité, Échéance… Ajoute ceux qui manquent, sans toucher aux tiens.")}</p>
        <div className="row">
          <button
            className="btn small"
            onClick={async () => {
              const n = await addClassics(true);
              setClassicsMsg(n ? plural(n, "{0} élément ajouté", "{0} éléments ajoutés") : tl("Rien à ajouter."));
            }}
          >
            <Icon name="sparkle" size={13} /> {tl("Ajouter les classiques manquants")}
          </button>
          <span className="muted small" role="status">{classicsMsg}</span>
        </div>
      </section>
    </>
  );
}
