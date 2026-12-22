import { useEffect, useRef, useState } from "react";
import type { Database, Property } from "../../api/types";
import { displayTitle } from "../../stores/tree";
import { t } from "../../i18n";
import { refTo } from "./formula";
import { formatScalar, formulaResult } from "./logic";
import { formulaFunctions, recipes } from "./recipes";

/** Éditeur de formule : exemples et propriétés à cliquer, résultat affiché pendant la saisie. */
export function FormulaEditor({ db, prop, titles, onSave }: { db: Database; prop: Property; titles: Map<string, string>; onSave: (expression: string) => void }) {
  const [text, setText] = useState(prop.options.expression ?? "");
  const area = useRef<HTMLTextAreaElement>(null);
  const saved = useRef(text);
  const commit = (expression = text) => {
    if (expression === saved.current) return;
    saved.current = expression;
    onSave(expression);
  };
  // Panneau fermé sans passer par « blur » (Échap, clic ailleurs) : la saisie est gardée.
  const latest = useRef(commit);
  latest.current = commit;
  useEffect(() => () => latest.current(), []);

  const insert = (s: string, caret = s.length) => {
    const el = area.current;
    if (!el) return;
    const at = el.selectionStart;
    setText(text.slice(0, at) + s + text.slice(el.selectionEnd));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at + caret, at + caret);
    });
  };

  // Aperçu sur la première ligne qui donne un résultat, sinon sur la première.
  const draft: Property = { ...prop, options: { ...prop.options, expression: text } };
  const draftDb = { ...db, properties: db.properties.map((p) => (p.id === prop.id ? draft : p)) };
  const results = draftDb.rows.slice(0, 50).map((row) => ({ row, r: formulaResult(draftDb, row, draft, titles) }));
  const shown = results.find(({ r }) => "error" in r || (r.value !== null && r.value !== "")) ?? results[0];
  const examples = recipes(db, prop);
  // Garde le curseur dans la zone de texte pendant un clic sur un bouton.
  const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault();

  return (
    <div className="formula-editor">
      <label className="field compact">
        <span>{t("Formule")}</span>
        <textarea
          ref={area}
          className="textarea mono"
          rows={2}
          spellCheck={false}
          value={text}
          placeholder={t("[Prix] * [Quantité]")}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => commit()}
        />
      </label>
      {text.trim() && shown && (
        <p className={`formula-preview small${"error" in shown.r ? " error" : ""}`} role="status">
          {"error" in shown.r ? (
            shown.r.error
          ) : (
            <>
              <span className="muted">{displayTitle(shown.row.page)} :</span> <strong>{formatScalar(draft, shown.r.value) || t("(vide)")}</strong>
            </>
          )}
        </p>
      )}
      {!text.trim() && examples.length > 0 && (
        <div className="formula-chips">
          <span className="field-label">{t("Exemples")}</span>
          {examples.map((r) => (
            <button
              key={r.label}
              className="chip"
              title={r.expression}
              onMouseDown={keepFocus}
              onClick={() => {
                setText(r.expression);
                commit(r.expression);
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
      <div className="formula-chips">
        <span className="field-label">{t("Propriétés")}</span>
        {db.properties
          .filter((p) => p.id !== prop.id)
          .map((p) => (
            <button key={p.id} className="chip" onMouseDown={keepFocus} onClick={() => insert(refTo(p.name))}>
              {p.name}
            </button>
          ))}
      </div>
      <div className="formula-chips">
        <span className="field-label">{t("Fonctions")}</span>
        {formulaFunctions().map((f) => (
          <button key={f.name} className="chip mono" title={f.hint} onMouseDown={keepFocus} onClick={() => insert(`${f.name}()`, f.name.length + (/^(aujourdhui|today)$/.test(f.name) ? 2 : 1))}>
            {f.name}
          </button>
        ))}
      </div>
    </div>
  );
}
