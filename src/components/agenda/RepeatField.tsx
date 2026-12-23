import { useState } from "react";
import { WEEKDAYS_SHORT } from "./dates";
import { buildRepeat, DAY_CODES, dayCode, parseRepeat, PRESETS, repeatLabel, type Repeat, type Unit } from "./repeat";
import { t } from "../../i18n";

const UNITS: [Unit, string][] = [
  ["DAILY", t("jours")],
  ["WEEKLY", t("semaines")],
  ["MONTHLY", t("mois")],
  ["YEARLY", t("ans")],
];

/** Choix d'une répétition : un rythme courant ou sur mesure, et un dernier jour facultatif. */
export function RepeatField({ id, rule, date, timed, disabled, title, onChange }: {
  id: string;
  rule: string | null;
  /** Première date (« 2027-01-05 »). */
  date: string;
  timed: boolean;
  disabled?: boolean;
  title?: string;
  onChange: (rule: string | null) => void;
}) {
  const r = rule ? parseRepeat(rule) : null;
  const preset = r && PRESETS.find((p) => p.rule === buildRepeat({ ...r, until: "" }, false));
  const [custom, setCustom] = useState(false);
  const set = (patch: Partial<Repeat>) => r && onChange(buildRepeat({ ...r, ...patch }, timed));
  const value = !rule ? "" : !r ? "other" : preset && !custom ? preset.rule : "custom";
  // Sans jour choisi, une répétition par semaine tombe le jour de la première date.
  const days = r?.days.length ? r.days : date ? [dayCode(date)] : [];

  return (
    <div className="repeat-field">
      <select
        id={id}
        className="input"
        value={value}
        disabled={disabled}
        title={title}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "other") return;
          setCustom(v === "custom");
          if (!v) onChange(null);
          else if (v === "custom") onChange(buildRepeat(r ?? { unit: "WEEKLY", every: 1, days: [], until: "" }, timed));
          else onChange(buildRepeat({ ...parseRepeat(v)!, until: r?.until ?? "" }, timed));
        }}
      >
        <option value="">{t("Ne se répète pas")}</option>
        {PRESETS.map((p) => (
          <option key={p.rule} value={p.rule}>
            {p.label}
          </option>
        ))}
        <option value="custom">{t("Personnalisée…")}</option>
        {value === "other" && <option value="other">{repeatLabel(rule)}</option>}
      </select>
      {r && value === "custom" && !disabled && (
        <>
          <div className="row">
            <span className="muted">{r.unit === "WEEKLY" ? t("Toutes les") : t("Tous les")}</span>
            <input
              type="number"
              className="input repeat-every"
              min={1}
              max={999}
              aria-label={t("Intervalle")}
              value={r.every}
              onChange={(e) => set({ every: Math.min(999, Math.max(1, Math.round(Number(e.target.value)) || 1)) })}
            />
            <select className="input" aria-label={t("Unité")} value={r.unit} onChange={(e) => set({ unit: e.target.value as Unit, days: [] })}>
              {UNITS.map(([u, l]) => (
                <option key={u} value={u}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {r.unit === "WEEKLY" && (
            <div className="repeat-days" role="group" aria-label={t("Jours de la semaine")}>
              {DAY_CODES.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  className={days.includes(d) ? "on" : ""}
                  aria-pressed={days.includes(d)}
                  onClick={() => {
                    const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
                    if (next.length) set({ days: next });
                  }}
                >
                  {WEEKDAYS_SHORT[i]}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {r && !disabled && (
        <label className="row repeat-until" title={t("Facultatif : sans date, la répétition ne s'arrête pas")}>
          <span className="muted">{t("Jusqu'au")}</span>
          <input type="date" className="input" min={date || undefined} value={r.until} onChange={(e) => set({ until: e.target.value })} />
        </label>
      )}
    </div>
  );
}
