import { Fragment, useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
import { usePrefs } from "../../stores/prefs";
import { currentBindings, setRecording } from "../../stores/shortcutKeys";
import { actionFor, assignShortcut, comboKeys, comboOf, comboProblem, type ComboProblem, SHORTCUTS, shortcutDef, type ShortcutDef, type ShortcutGroup, type ShortcutId } from "../../stores/shortcuts";
import { Icon } from "../common/Icon";

const GROUPS: [ShortcutGroup, string][] = [
  ["app", t("Partout dans Carnet")],
  ["page", t("Sur une page")],
  ["editor", t("Dans l'éditeur")],
  ["system", t("Depuis les autres applications")],
];

const PROBLEMS: Record<ComboProblem, string> = {
  modifier: t("Ajoute Ctrl ou Alt (ou choisis une touche F1 à F12)."),
  reserved: t("Ce raccourci est réservé au système ou à l'édition du texte."),
  global: t("Ce raccourci demande une lettre, un chiffre, Espace ou une touche F1 à F12."),
};

/** Raccourcis qui ne se changent pas. */
const FIXED: [string, string][] = [
  [t("Ctrl Maj V"), t("Coller sans mise en forme")],
  [t("Alt ← / Alt →"), t("Page précédente / suivante (aussi avec les boutons de la souris)")],
  ["← → / A / M / S / N", t("Calendrier : période précédente / suivante, aujourd'hui, mois, semaine, nouvel événement")],
  [t("↑ ↓ / Espace / Suppr / N"), t("Tâches : parcourir, cocher, supprimer, nouvelle tâche")],
  ["/", t("Menu des blocs dans l'éditeur")],
  ["@", t("Lier une autre page ou une date (@demain, @25 déc)")],
  [":cafe", t("Insérer un emoji")],
  ["↑ ↓ → ← / F2", t("Parcourir l'arborescence des pages, renommer")],
  [t("Ctrl + clic"), t("Ouvrir un lien web dans le navigateur")],
  [t("Ctrl Z / Ctrl Y"), t("Annuler / rétablir (carte mentale)")],
];

interface Pending {
  id: ShortcutId;
  /** Raccourci déjà pris, en attente de confirmation. */
  combo?: string;
  problem?: ComboProblem;
}

/** Paramètres → Raccourcis clavier : clic sur un raccourci, puis la nouvelle combinaison. */
export function ShortcutsSettings() {
  const { shortcuts, setShortcuts, globalShortcut, setGlobalShortcut } = usePrefs();
  const [pending, setPending] = useState<Pending | null>(null);
  const bindings = currentBindings();
  const listening = pending && !pending.combo ? pending.id : null;
  const row = useRef<HTMLLIElement>(null);

  const apply = (id: ShortcutId, combo: string | null) => {
    setShortcuts(assignShortcut(usePrefs.getState().shortcuts, id, combo));
    setPending(null);
  };
  /** Applique, ou demande confirmation si une autre action utilise déjà ce raccourci. */
  const propose = (id: ShortcutId, combo: string) => {
    const other = actionFor(currentBindings(), combo);
    if (other && other !== id) setPending({ id, combo });
    else apply(id, combo);
  };

  useEffect(() => {
    if (!listening) return;
    setRecording(true);
    const onKey = (e: KeyboardEvent) => {
      const combo = comboOf(e);
      if (combo === "Tab" || combo === "Shift+Tab") return setPending(null);
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!combo) return;
      if (combo === "Escape") return setPending(null);
      if (combo === "Backspace" || combo === "Delete") return apply(listening, null);
      const problem = comboProblem(combo, listening);
      if (problem) setPending({ id: listening, problem });
      else propose(listening, combo);
    };
    const onDown = (e: MouseEvent) => {
      if (!row.current?.contains(e.target as Node)) setPending(null);
    };
    const onBlur = () => setPending(null);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("blur", onBlur);
    return () => {
      setRecording(false);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("blur", onBlur);
    };
  }, [listening]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderRow = ({ id, label, def }: ShortcutDef) => {
    const combo = bindings[id];
    const active = pending?.id === id ? pending : null;
    const other = active?.combo ? actionFor(bindings, active.combo) : null;
    return (
      <li key={id} ref={active ? row : undefined} data-shortcut={id}>
        <span>{label}</span>
        <span className="keys">
          {combo !== def && (
            <button className="icon-btn tiny" title={t("Rétablir le raccourci par défaut")} aria-label={t("Rétablir le raccourci par défaut : {0}", label)} onClick={() => (def ? propose(id, def) : apply(id, null))}>
              <Icon name="refresh" size={13} />
            </button>
          )}
          {combo && (
            <button className="icon-btn tiny" title={t("Retirer le raccourci")} aria-label={t("Retirer le raccourci : {0}", label)} onClick={() => apply(id, null)}>
              <Icon name="close" size={13} />
            </button>
          )}
          <button
            className={`shortcut-key${listening === id ? " on" : ""}`}
            title={t("Modifier le raccourci")}
            aria-label={t("Modifier le raccourci : {0}", `${label}, ${listening === id ? t("Appuie sur les touches…") : combo ? comboKeys(combo).join(" ") : t("Aucun")}`)}
            onClick={() => setPending(listening === id ? null : { id })}
          >
            {listening === id ? t("Appuie sur les touches…") : combo ? comboKeys(combo).map((k, i) => <Fragment key={i}> <kbd>{k}</kbd></Fragment>) : <span className="muted">{t("Aucun")}</span>}
          </button>
        </span>
        {active?.problem && (
          <p className="shortcut-note small" role="alert">
            {PROBLEMS[active.problem]}
          </p>
        )}
        {active?.combo && other && (
          <div className="shortcut-note small" role="alert">
            <span>{t("{0} sert déjà à « {1} ».", comboKeys(active.combo).join(" "), shortcutDef(other).label)}</span>
            <button className="btn small primary" autoFocus onClick={() => apply(id, active.combo!)}>
              {t("Remplacer")}
            </button>
            <button className="btn small" onClick={() => setPending(null)}>
              {t("Annuler")}
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      <p className="muted small">{t("Clique sur un raccourci puis appuie sur les nouvelles touches. Échap annule, Retour arrière retire le raccourci. Sur macOS, Ctrl correspond à ⌘.")}</p>
      {GROUPS.map(([g, title]) => (
        <section key={g} className="card">
          <h3>{title}</h3>
          {g === "system" && (
            <label className="check">
              <input type="checkbox" checked={globalShortcut} onChange={(e) => setGlobalShortcut(e.target.checked)} />
              {t("Activer la capture rapide")}
            </label>
          )}
          <ul className="shortcut-list">{SHORTCUTS.filter((s) => s.group === g).map(renderRow)}</ul>
        </section>
      ))}
      <div className="row shortcut-reset">
        <button
          className="btn small ghost"
          disabled={!Object.keys(shortcuts).length}
          onClick={() => {
            setPending(null);
            setShortcuts({});
          }}
        >
          <Icon name="refresh" size={13} /> {t("Rétablir tous les raccourcis")}
        </button>
      </div>
      <section className="card">
        <h3>{t("Autres raccourcis")}</h3>
        <p className="muted small">{t("Ceux-ci ne se modifient pas.")}</p>
        <ul className="shortcut-list">
          {FIXED.map(([k, l]) => (
            <li key={k}>
              <span>{l}</span>
              <span className="keys">
                {k.split(" ").map((p, i) => (p === "/" && i > 0 ? <span key={i}> / </span> : <kbd key={i}>{p}</kbd>))}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
