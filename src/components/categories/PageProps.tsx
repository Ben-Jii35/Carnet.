import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { PageMeta, PageProperty } from "../../api/types";
import { useApp } from "../../stores/app";
import { useCategories } from "../../stores/categories";
import { Icon } from "../common/Icon";
import { Popover, usePopover } from "../common/Popover";
import { CategoryPicker } from "./CategoryPicker";
import { PROPERTY_TYPE_LABELS, PropertyForm } from "./forms";
import { propertyColor, propertyIcon } from "./look";
import { LookTile } from "./LookPicker";
import { t as tl } from "../../i18n";

/** Valeur d'une propriété à choix : étiquette de couleur, liste au clic. */
function SelectValue({ prop, value, onChange, autoOpen }: { prop: PageProperty; value: unknown; onChange: (v: unknown) => void; autoOpen: boolean }) {
  const pop = usePopover();
  const btn = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const choices = prop.options.choices ?? [];
  const current = choices.find((c) => c.id === value);
  useEffect(() => {
    if (autoOpen && btn.current) pop.open({ currentTarget: btn.current });
  }, [autoOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => {
    pop.close();
    setEditing(false);
  };
  const pick = (id: string | null) => {
    close();
    onChange(id);
  };
  return (
    <>
      <button ref={btn} className="prop-select" aria-haspopup="listbox" aria-label={`${prop.name} : ${current?.name ?? tl("Vide")}`} onClick={pop.open}>
        {current ? <span className={`tag tag-${current.color}`}>{current.name}</span> : <span className="muted">{tl("Vide")}</span>}
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={close} width={editing ? 270 : 220} className="cat-pop">
          {editing ? (
            <PropertyForm property={prop} onBack={() => setEditing(false)} onDone={() => setEditing(false)} />
          ) : (
            <>
              <div role="listbox" aria-label={prop.name} className="cat-options">
                {choices.map((c) => (
                  <button key={c.id} role="option" aria-selected={c.id === value} className="picker-row" onClick={() => pick(c.id)}>
                    <span className={`tag tag-${c.color}`}>{c.name}</span>
                    {c.id === value && <Icon name="check" size={13} className="check-mark" />}
                  </button>
                ))}
              </div>
              <button className="cat-create muted" onClick={() => setEditing(true)}>
                <Icon name="pen" size={12} /> {tl("Modifier les choix…")}
              </button>
            </>
          )}
        </Popover>
      )}
    </>
  );
}

function ValueEditor({ prop, value, onChange, autoOpen }: { prop: PageProperty; value: unknown; onChange: (v: unknown) => void; autoOpen?: boolean }) {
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
      return <SelectValue prop={prop} value={value} onChange={onChange} autoOpen={!!autoOpen} />;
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

/** Demande d'ajout venue de l'en-tête ou du menu de la page. */
export interface PropRequest {
  kind: "category" | "property";
  anchor: DOMRect;
}

/** Catégories et propriétés libres d'une page, sous son titre. Rien ne s'affiche tant que la page n'en a pas. */
export function PageProps({
  page, locked, request, onRequest,
}: { page: PageMeta; locked: boolean; request: PropRequest | null; onRequest: (r: PropRequest | null) => void }) {
  const hasCategories = useCategories((s) => (s.byType.page[page.id] ?? []).length > 0);
  const { properties, loadProperties } = useCategories();
  const fail = useApp((s) => s.fail);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const add = usePopover();
  const look = usePopover();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);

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

  const closeAdd = () => {
    add.close();
    setCreating(false);
    onRequest(null);
  };
  /** Ajoute une propriété à la page ; une liste de choix s'ouvre tout de suite. */
  const addToPage = (p: PageProperty) => {
    closeAdd();
    setJustAdded(p.id);
    const v = initial(p);
    if (v === "" || v === null) setValues((x) => ({ ...x, [p.id]: "" }));
    else set(p.id, v);
  };
  const edited = properties.find((p) => p.id === editing);

  const pickCategory = request?.kind === "category" ? request.anchor : null;
  const addAnchor = add.anchor ?? (request?.kind === "property" ? request.anchor : null);
  const showCategories = hasCategories || !!pickCategory;
  const showProperties = !locked && shown.length > 0;
  if (!showCategories && !showProperties && !addAnchor) return null;

  return (
    <div className="page-props">
      {showCategories && (
        <div className="page-prop">
          <span className="row-prop-name">
            <LookTile icon="tag" color="var(--fg-muted)" />
            <span className="ellipsis">{tl("Catégories")}</span>
          </span>
          <span className="row-prop-value">
            <CategoryPicker itemType="page" itemId={page.id} label={tl("Ajouter")} openAt={pickCategory} onOpenAt={(anchor) => onRequest(anchor && { kind: "category", anchor })} />
          </span>
        </div>
      )}
      {!locked &&
        shown.map((p) => (
          <div key={p.id} className="page-prop">
            <button
              className="row-prop-name prop-name-btn"
              title={`${PROPERTY_TYPE_LABELS[p.type]} · ${tl("couleur et icône")}`}
              onClick={(e) => {
                setEditing(p.id);
                look.open(e);
              }}
            >
              <LookTile icon={propertyIcon(p)} color={propertyColor(p)} />
              <span className="ellipsis">{p.name}</span>
            </button>
            <span className="row-prop-value">
              <ValueEditor prop={p} autoOpen={justAdded === p.id} value={values[p.id] === "" ? null : values[p.id]} onChange={(v) => {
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
      {showProperties && (
        <button className="ghost-action prop-add" onClick={add.open}>
          <Icon name="plus" size={12} /> {tl("Propriété")}
        </button>
      )}
      {addAnchor && (
        <Popover anchor={addAnchor} onClose={closeAdd} width={270} className="cat-pop">
          {creating ? (
            <PropertyForm onBack={() => setCreating(false)} onDone={addToPage} />
          ) : (
            <>
              <div className="cat-options">
                {available.map((p) => (
                  <button key={p.id} className="picker-row prop-option" onClick={() => addToPage(p)}>
                    <LookTile icon={propertyIcon(p)} color={propertyColor(p)} />
                    <span className="ellipsis grow">{p.name}</span>
                    <span className="muted small">{PROPERTY_TYPE_LABELS[p.type]}</span>
                  </button>
                ))}
              </div>
              <button className="cat-create" onClick={() => setCreating(true)}>
                <Icon name="plus" size={12} /> {tl("Nouvelle propriété…")}
              </button>
            </>
          )}
        </Popover>
      )}
      {look.anchor && edited && (
        <Popover anchor={look.anchor} onClose={look.close} width={270} className="cat-pop">
          <PropertyForm key={edited.id} property={edited} onDone={look.close} />
        </Popover>
      )}
    </div>
  );
}
