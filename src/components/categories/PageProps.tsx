import { useEffect, useState } from "react";
import { api } from "../../api";
import type { PageMeta, PageProperty, PagePropertyType } from "../../api/types";
import { useApp } from "../../stores/app";
import { useCategories } from "../../stores/categories";
import { ContextMenu, type MenuItem } from "../common/ContextMenu";
import { Icon, type IconName } from "../common/Icon";
import { askText } from "../common/prompt";
import { CategoryPicker } from "./CategoryPicker";
import { t as tl } from "../../i18n";

export const PROPERTY_TYPE_LABELS: Record<PagePropertyType, string> = {
  text: tl("Texte"),
  number: tl("Nombre"),
  date: "Date",
  checkbox: tl("Case à cocher"),
  url: tl("Lien"),
  select: tl("Choix"),
};

const PROPERTY_TYPE_ICONS: Record<PagePropertyType, IconName> = { text: "text", number: "hash", date: "calendar", checkbox: "checkbox", url: "link", select: "tag" };

function ValueEditor({ prop, value, onChange }: { prop: PageProperty; value: unknown; onChange: (v: unknown) => void }) {
  const [draft, setDraft] = useState(value == null ? "" : String(value));
  useEffect(() => setDraft(value == null ? "" : String(value)), [value]);
  const commit = () => {
    const t = draft.trim();
    if (t === (value == null ? "" : String(value))) return;
    if (!t) return onChange(null);
    if (prop.type === "number") {
      const n = Number(t.replace(",", "."));
      if (Number.isFinite(n)) onChange(n);
      else setDraft(value == null ? "" : String(value));
      return;
    }
    onChange(t);
  };
  switch (prop.type) {
    case "checkbox":
      return <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} aria-label={prop.name} />;
    case "date":
      return <input type="date" className="input prop-input" value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || null)} aria-label={prop.name} />;
    case "select":
      return (
        <select className="input prop-input" value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || null)} aria-label={prop.name}>
          <option value="">—</option>
          {(prop.options.choices ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      );
    case "url":
      return (
        <span className="row grow">
          <input className="input prop-input" value={draft} placeholder="https://…" onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} aria-label={prop.name} />
          {typeof value === "string" && value && (
            <button className="icon-btn tiny" title={tl("Ouvrir le lien")} onClick={() => import("@tauri-apps/plugin-opener").then((m) => m.openUrl(value))}>
              <Icon name="link" size={12} />
            </button>
          )}
        </span>
      );
    default:
      return (
        <input
          className="input prop-input"
          inputMode={prop.type === "number" ? "decimal" : undefined}
          value={draft}
          placeholder={tl("Vide")}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && commit()}
          aria-label={prop.name}
        />
      );
  }
}

/** Catégories et propriétés libres d'une page, sous son titre. */
export function PageProps({ page, locked }: { page: PageMeta; locked: boolean }) {
  const { properties, loadProperties } = useCategories();
  const fail = useApp((s) => s.fail);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let alive = true;
    api.pagePropertyValues(page.id).then((v) => alive && setValues(v)).catch(fail);
    return () => {
      alive = false;
    };
  }, [page.id, fail]);

  const set = async (propId: string, v: unknown) => {
    const prev = values;
    const next = { ...values };
    if (v === null) delete next[propId];
    else next[propId] = v;
    setValues(next);
    try {
      await api.pagePropertySet(page.id, propId, v);
      loadProperties();
    } catch (e) {
      setValues(prev);
      fail(e);
    }
  };

  const shown = properties.filter((p) => p.id in values);
  const available = properties.filter((p) => !(p.id in values));
  const initial = (p: PageProperty): unknown =>
    p.type === "checkbox" ? false : p.type === "date" ? new Date().toISOString().slice(0, 10) : p.type === "number" ? 0 : p.type === "select" ? (p.options.choices?.[0]?.id ?? null) : "";

  const newProperty = async (type: PagePropertyType) => {
    const name = await askText({ title: tl("Nouvelle propriété ({0})", PROPERTY_TYPE_LABELS[type].toLowerCase()), label: tl("Nom"), confirmLabel: tl("Créer") });
    if (!name?.trim()) return;
    let options = {};
    if (type === "select") {
      const raw = await askText({ title: tl("Choix possibles"), label: tl("Séparés par des virgules"), placeholder: tl("À lire, En cours, Lu"), confirmLabel: tl("Valider") });
      const names = (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      options = { choices: names.map((n, i) => ({ id: crypto.randomUUID(), name: n, color: ["gray", "blue", "green", "orange", "purple", "pink", "red", "yellow"][i % 8] })) };
    }
    try {
      const p = await api.pagePropertyCreate(name.trim(), type, options);
      await loadProperties();
      if (type !== "text") await set(p.id, initial(p));
      else setValues((v) => ({ ...v, [p.id]: "" }));
    } catch (e) {
      fail(e);
    }
  };

  const items: MenuItem[] = [
    ...available.map((p) => ({ icon: PROPERTY_TYPE_ICONS[p.type], label: `${p.name} · ${PROPERTY_TYPE_LABELS[p.type].toLowerCase()}`, onClick: () => (p.type === "text" || p.type === "url" ? setValues((v) => ({ ...v, [p.id]: "" })) : set(p.id, initial(p))) })),
    ...(Object.keys(PROPERTY_TYPE_LABELS) as PagePropertyType[]).map((t) => ({ icon: PROPERTY_TYPE_ICONS[t], label: tl("Nouvelle propriété : {0}…", PROPERTY_TYPE_LABELS[t].toLowerCase()), onClick: () => newProperty(t) })),
  ];

  return (
    <div className="page-props">
      <div className="page-prop">
        <span className="row-prop-name">
          <Icon name="tag" size={13} /> {tl("Catégories")}
        </span>
        <span className="row-prop-value">
          <CategoryPicker itemType="page" itemId={page.id} label={tl("Ajouter")} />
        </span>
      </div>
      {!locked &&
        shown.map((p) => (
          <div key={p.id} className="page-prop">
            <span className="row-prop-name" title={PROPERTY_TYPE_LABELS[p.type]}>
              <Icon name={p.type === "date" ? "calendar" : p.type === "checkbox" ? "check" : p.type === "url" ? "link" : p.type === "select" ? "chevronDown" : "page"} size={13} />
              {p.name}
            </span>
            <span className="row-prop-value">
              <ValueEditor prop={p} value={values[p.id] === "" ? null : values[p.id]} onChange={(v) => {
                  // Vider un champ texte garde la ligne affichée ; la valeur est retirée du coffre.
                  if (v === null && ["text", "url", "number"].includes(p.type)) {
                    setValues((x) => ({ ...x, [p.id]: "" }));
                    api.pagePropertySet(page.id, p.id, null).catch(fail);
                  } else set(p.id, v);
                }} />
              <button className="icon-btn tiny prop-remove" title={tl("Retirer de la page")} onClick={() => set(p.id, null)}>
                <Icon name="close" size={11} />
              </button>
            </span>
          </div>
        ))}
      {!locked && (
        <button className="ghost-action prop-add" onClick={(e) => setMenu({ x: e.clientX, y: e.clientY + 8 })}>
          <Icon name="plus" size={12} /> {tl("Propriété")}
        </button>
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={items} onClose={() => setMenu(null)} />}
    </div>
  );
}
