import { iconText } from "../common/iconValue";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import { getVersion } from "@tauri-apps/api/app";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../../api";
import type { BackupEntry, BackupPage, BackupSettings, CleanupReport, Theme } from "../../api/types";
import { useApp, type SettingsTab } from "../../stores/app";
import { useAgenda } from "../../stores/agenda";
import {
  ACCENTS,
  HOME_BLOCKS,
  ZONE_LABELS,
  DAY_REMINDER_CHOICES,
  EVENT_REMINDER_CHOICES,
  JOURNAL_REMINDER_CHOICES,
  SPELL_LANGS,
  moduleDef,
  moveModule,
  toggleModule,
  usePrefs,
  zoneModules,
  type EditorFont,
  type PageWidth,
  type SidebarZone,
  type SpellLang,
  type TextSize,
} from "../../stores/prefs";
import { quitApp } from "../../stores/background";
import { pageTemplates } from "../../stores/templates";
import { RELEASES_URL, useUpdates } from "../../stores/updates";
import { removeWord } from "../../stores/spell";
import { testReminder } from "../../stores/reminders";
import { BACKUP_UNITS, type BackupUnit, bestUnit, UNIT_MINUTES } from "../../stores/backupInterval";
import { getTrashAuto, setTrashAuto, TRASH_AUTO_CHOICES } from "../../stores/trashAuto";
import { Icon, type IconName } from "../common/Icon";
import { AiSettings } from "./AiSettings";
import { BackupLock, RestoreDialog } from "./BackupLock";
import { ClipperSettings } from "./ClipperSettings";
import { CategoriesSettings } from "../categories/CategoriesSettings";
import { flushAll } from "../editor/autosave";
import { BackupPagesDialog } from "./BackupPages";
import { exportVault } from "../../stores/vaultExport";
import { NOTES_LOCK } from "../../stores/locks";
import { openImportDialog } from "../common/ImportDialog";
import { NoteLock } from "./NoteLock";
import { getJournalTemplate, setJournalTemplate } from "../../stores/journal";
import { shortcutLabel, withShortcut } from "../../stores/shortcutKeys";
import { ShortcutsSettings } from "./ShortcutsSettings";
import { type LangPref, langPref, locale, setLangPref, t as tl } from "../../i18n";

const fmtDate = (ms: number) => new Date(ms).toLocaleString(locale());
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.ceil(n / 1024)} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`);

export function SettingsView({ tab }: { tab?: SettingsTab }) {
  const setView = useApp((s) => s.setView);
  const [query, setQuery] = useState("");
  const current = SECTIONS.find((x) => x.id === tab) ?? SECTIONS[0];
  const q = normalize(query.trim());
  const matches = q ? SECTIONS.filter((x) => normalize(`${x.label} ${x.description} ${x.keywords}`).includes(q)) : SECTIONS;
  const go = (id: SettingsTab) => setView({ kind: "settings", tab: id });

  return (
    <div className="settings">
      <nav className="settings-nav" aria-label={tl("Catégories des paramètres")}>
        <h1>{tl("Paramètres")}</h1>
        <div className="settings-search">
          <Icon name="search" size={14} />
          <input
            value={query}
            placeholder={tl("Chercher un réglage")}
            aria-label={tl("Chercher un réglage")}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches[0]) go(matches[0].id);
              if (e.key === "Escape") setQuery("");
            }}
          />
        </div>
        {GROUPS.map((g) => {
          const items = matches.filter((x) => x.group === g);
          if (!items.length) return null;
          return (
            <div key={g} className="settings-group">
              <h4 className="side-heading">{tl(g)}</h4>
              {items.map((x) => (
                <button
                  key={x.id}
                  className={`side-btn${x.id === current.id ? " active" : ""}`}
                  aria-current={x.id === current.id ? "page" : undefined}
                  onClick={() => go(x.id)}
                >
                  <Icon name={x.icon} className="ico" /> {x.label}
                </button>
              ))}
            </div>
          );
        })}
        {matches.length === 0 && <p className="muted small pad">{tl("Aucun réglage ne correspond.")}</p>}
      </nav>
      <div className="settings-content" key={current.id}>
        <header className="settings-head">
          <h2>
            <Icon name={current.icon} size={24} className="muted" /> {current.label}
          </h2>
          <p className="muted">{current.description}</p>
        </header>
        <current.Component />
      </div>
    </div>
  );
}

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const GROUPS = ["Application", "Coffre", "Avancé"] as const;

interface Section {
  id: SettingsTab;
  label: string;
  icon: IconName;
  group: (typeof GROUPS)[number];
  description: string;
  keywords: string;
  Component: () => ReactNode;
}

const SECTIONS: Section[] = [
  {
    id: "general",
    label: tl("Général"),
    icon: "settings",
    group: "Application",
    description: tl("Thème, couleur, taille du texte, police, écriture et démarrage."),
    keywords: tl("typographie guillemets ecriture apparence theme clair sombre systeme couleur accent taille texte police largeur demarrage ouverture derniere page raccourci global capture rapide orthographe correcteur fautes dictionnaire langue machine a ecrire focus defilement fermer fermeture quitter arriere-plan horloge"),
    Component: () => (
      <>
        <Appearance />
        <Writing />
        <Startup />
        <Closing />
      </>
    ),
  },
  {
    id: "sidebar",
    label: tl("Barre latérale"),
    icon: "panelLeft",
    group: "Application",
    description: tl("Choisis les modules affichés, leur ordre et le comportement de la barre."),
    keywords: tl("modules masquer cacher ordre reorganiser taches calendrier favoris categories corbeille epingler replier"),
    Component: SidebarSettings,
  },
  {
    id: "home",
    label: tl("Accueil"),
    icon: "home",
    group: "Application",
    description: tl("Les blocs affichés sur la page d'accueil et la note du jour."),
    keywords: tl("tableau de bord recents aujourd'hui favoris creation rapide note du jour journal modele"),
    Component: () => (
      <>
        <HomeSettings />
        <JournalSettings />
      </>
    ),
  },
  {
    id: "reminders",
    label: tl("Rappels"),
    icon: "clock",
    group: "Application",
    description: tl("Notifications pour les tâches, les événements et la note du jour."),
    keywords: tl("notification rappel alerte alarme tache evenement minutes avant"),
    Component: RemindersSettings,
  },
  {
    id: "shortcuts",
    label: tl("Raccourcis clavier"),
    icon: "keyboard",
    group: "Application",
    description: tl("Choisis tes raccourcis pour chaque action."),
    keywords: tl("clavier touches ctrl commande personnaliser modifier raccourci global"),
    Component: ShortcutsSettings,
  },
  {
    id: "vault",
    label: tl("Coffre et sauvegardes"),
    icon: "folder",
    group: "Coffre",
    description: tl("Nom et emplacement du coffre, sauvegardes automatiques et nettoyage des fichiers."),
    keywords: tl("corbeille vider automatiquement renommer dossier sauvegarde restaurer backup nettoyage fichiers orphelins export import markdown obsidian notion"),
    Component: () => (
      <>
        <VaultSection />
        <PortabilitySection />
        <BackupSection />
        <TrashAutoSection />
        <Maintenance />
      </>
    ),
  },
  {
    id: "organisation",
    label: tl("Catégories et propriétés"),
    icon: "tag",
    group: "Coffre",
    description: tl("Étiquettes de couleur et champs libres des pages."),
    keywords: tl("categories etiquettes couleurs proprietes champs"),
    Component: CategoriesSettings,
  },
  {
    id: "security",
    label: tl("Pages verrouillées"),
    icon: "lock",
    group: "Coffre",
    description: tl("Mot de passe commun, chiffrement, reverrouillage automatique."),
    keywords: tl("securite mot de passe verrou chiffrement notes taches"),
    Component: () => (
      <>
        <SecuritySection />
        <NoteLock />
      </>
    ),
  },
  {
    id: "ai",
    label: tl("Assistant IA"),
    icon: "sparkle",
    group: "Avancé",
    description: tl("Fournisseurs d'IA (API ou modèle local) et clés."),
    keywords: tl("ia intelligence artificielle api cle modele ollama openai anthropic"),
    Component: AiSettings,
  },
  {
    id: "clipper",
    label: tl("Web clipper"),
    icon: "link",
    group: "Avancé",
    description: tl("Enregistrer une page web dans Carnet, depuis son adresse ou le navigateur."),
    keywords: tl("web clipper page internet article navigateur extension firefox chrome url lien enregistrer"),
    Component: ClipperSettings,
  },

  {
    id: "about",
    label: tl("À propos"),
    icon: "info",
    group: "Avancé",
    description: tl("Version, mises à jour, licence et code source."),
    keywords: tl("version mise a jour nouvelle licence github open source statistiques chiffres"),
    Component: About,
  },
];

function Writing() {
  const { typography, setTypography, globalShortcut, setGlobalShortcut, globalOpens, setGlobalOpens, spellcheck, setSpellcheck, typewriter, setTypewriter } = usePrefs();
  return (
    <>
    <section className="card">
      <h3>{tl("Écriture")}</h3>
      <label className="check">
        <input type="checkbox" checked={typography} onChange={(e) => setTypography(e.target.checked)} />
        {tl("Typographie française automatique")}
      </label>
      <p className="muted small">
        {tl("Guillemets « » à la place de \"\", tiret long avec --, … avec trois points et espace insécable avant ? ! ; :. Retour arrière juste après annule.")}
      </p>
      <label className="check">
        <input type="checkbox" checked={spellcheck} onChange={(e) => setSpellcheck(e.target.checked)} />
        {tl("Souligner les fautes d'orthographe")}
      </label>
      {spellcheck && <SpellDictionaries />}
      <label className="check">
        <input type="checkbox" checked={typewriter} onChange={(e) => setTypewriter(e.target.checked)} />
        {tl("Défilement machine à écrire en mode focus")}
      </label>
      <p className="muted small">{withShortcut(tl("La ligne que tu écris reste au milieu de l'écran en mode focus"), "focus")}.</p>
    </section>
    <section className="card">
      <h3>{tl("Capture rapide")}</h3>
      <label className="check">
        <input type="checkbox" checked={globalShortcut} onChange={(e) => setGlobalShortcut(e.target.checked)} />
        {tl("Raccourci global")} <kbd>{shortcutLabel("global") ?? tl("Aucun")}</kbd>
      </label>
      {globalShortcut && (
        <div className="segmented" role="group" aria-label={tl("Ce que le raccourci ouvre")}>
          <button className={globalOpens === "capture" ? "on" : ""} aria-pressed={globalOpens === "capture"} onClick={() => setGlobalOpens("capture")}>
            {tl("Une petite fenêtre")}
          </button>
          <button className={globalOpens === "app" ? "on" : ""} aria-pressed={globalOpens === "app"} onClick={() => setGlobalOpens("app")}>
            {tl("Carnet en entier")}
          </button>
        </div>
      )}
      <p className="muted small">
        {globalOpens === "app"
          ? tl("Depuis n'importe quelle application, fait apparaître Carnet avec la palette ouverte : tape une note, une tâche ou une page, puis Entrée. Carnet doit être lancé.")
          : tl("Depuis n'importe quelle application, ouvre un champ pour noter une tâche, un événement ou une idée, sans quitter ce que tu fais. Carnet doit être lancé.")}{" "}
        {tl("Le raccourci se change dans Raccourcis clavier.")}
      </p>
    </section>
    </>
  );
}

/** Choix des dictionnaires du correcteur et mots ajoutés par l'utilisateur. */
function SpellDictionaries() {
  const { spellLangs, setSpellLangs } = usePrefs();
  const words = useApp((s) => s.config.spellWords) ?? [];
  const [first, second] = spellLangs;
  return (
    <div className="spell-settings">
      <div className="form-grid">
        <label htmlFor="spell-lang">{tl("Dictionnaire")}</label>
        <select
          id="spell-lang"
          value={first ?? ""}
          onChange={(e) => {
            const lang = e.target.value as SpellLang | "";
            setSpellLangs(lang ? [lang, ...(second && second !== lang ? [second] : [])] : []);
          }}
        >
          <option value="">{tl("Celui du système")}</option>
          {SPELL_LANGS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
        {first && (
          <>
            <label htmlFor="spell-lang-2">{tl("Deuxième langue")}</label>
            <select id="spell-lang-2" value={second ?? ""} onChange={(e) => setSpellLangs(e.target.value ? [first, e.target.value as SpellLang] : [first])}>
              <option value="">{tl("Aucune")}</option>
              {SPELL_LANGS.filter((l) => l.id !== first).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      <p className="muted small">
        {first
          ? tl("Dictionnaires de Carnet, hors ligne, pour le texte des pages. Clic droit sur un mot souligné : corrections, ajout au dictionnaire ou ignorer.")
          : tl("Le système corrige dans sa propre langue. Choisis un dictionnaire de Carnet pour en changer.")}
      </p>
      {first && words.length > 0 && (
        <>
          <p className="small">{tl("Mots ajoutés au dictionnaire")}</p>
          <div className="chips">
            {words.map((w) => (
              <button key={w} className="chip" title={tl("Retirer du dictionnaire")} aria-label={tl("Retirer « {0} » du dictionnaire", w)} onClick={() => void removeWord(w)}>
                {w} <Icon name="close" size={11} />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Startup() {
  const { startView, setStartView, keepRunning } = usePrefs();
  // Windows peut aussi le couper de son côté : c'est lui qui dit ce qu'il en est.
  const [auto, setAuto] = useState<boolean | null>(null);
  useEffect(() => {
    api.autostartGet().then(setAuto).catch(() => setAuto(null));
  }, []);
  return (
    <section className="card">
      <h3>{tl("Au démarrage")}</h3>
      <div className="segmented">
        <button className={startView === "home" ? "on" : ""} onClick={() => setStartView("home")}>
          {tl("Afficher l'accueil")}
        </button>
        <button className={startView === "last" ? "on" : ""} onClick={() => setStartView("last")}>
          {tl("Reprendre la dernière page")}
        </button>
        <button className={startView === "journal" ? "on" : ""} onClick={() => setStartView("journal")}>
          {tl("Ouvrir la note du jour")}
        </button>
      </div>
      <p className="muted small">{tl("S'applique aussi quand tu changes de coffre.")}</p>
      {auto !== null && (
        <>
          <label className="check">
            <input type="checkbox" checked={auto} onChange={(e) => api.autostartSet(e.target.checked).then(setAuto).catch(useApp.getState().fail)} />
            {tl("Lancer Carnet au démarrage de l'ordinateur")}
          </label>
          <p className="muted small">
            {keepRunning
              ? tl("Il attend près de l'horloge, sans ouvrir de fenêtre : tes rappels sonnent dès l'allumage.")
              : tl("Sa fenêtre s'ouvre à chaque démarrage de l'ordinateur.")}
          </p>
        </>
      )}
    </section>
  );
}

function Closing() {
  const { keepRunning, setKeepRunning } = usePrefs();
  return (
    <section className="card">
      <h3>{tl("En fermant la fenêtre")}</h3>
      <div className="segmented">
        <button className={keepRunning ? "on" : ""} aria-pressed={keepRunning} onClick={() => setKeepRunning(true)}>
          {tl("Garder Carnet actif")}
        </button>
        <button className={keepRunning ? "" : "on"} aria-pressed={!keepRunning} onClick={() => setKeepRunning(false)}>
          {tl("Quitter Carnet")}
        </button>
      </div>
      <p className="muted small">
        {keepRunning
          ? tl("Les rappels, les sauvegardes et l'IA continuent. Rouvre Carnet avec son icône près de l'horloge, ou en le relançant. Les pages verrouillées se referment.")
          : tl("Plus de rappels tant que Carnet n'est pas relancé.")}
      </p>
      {keepRunning && (
        <div className="row">
          <button className="btn small" onClick={() => void quitApp()}>
            {tl("Quitter maintenant")}
          </button>
        </div>
      )}
    </section>
  );
}

function RemindersSettings() {
  const { reminders, setReminders } = usePrefs();
  return (
    <section className="card">
      <h3>{tl("Rappels")}</h3>
      <label className="check">
        <input type="checkbox" checked={reminders.tasks} onChange={(e) => setReminders({ tasks: e.target.checked })} />
        {tl("Prévenir quand une tâche arrive à son heure")}
      </label>
      <div className="form-grid">
        <label htmlFor="rem-day">{tl("Tâches et journées entières")}</label>
        <select id="rem-day" value={reminders.dayTasksAt} onChange={(e) => setReminders({ dayTasksAt: e.target.value })}>
          {DAY_REMINDER_CHOICES.map((h) => (
            <option key={h} value={h}>
              {h ? tl("La liste du jour à {0} h", Number(h.slice(0, 2))) : tl("Pas de rappel")}
            </option>
          ))}
        </select>
        <label htmlFor="rem-events">{tl("Événements à heure fixe")}</label>
        <select id="rem-events" value={reminders.eventsBefore} onChange={(e) => setReminders({ eventsBefore: Number(e.target.value) })}>
          {EVENT_REMINDER_CHOICES.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? tl("Pas de rappel") : m === 60 ? tl("1 heure avant") : tl("{0} minutes avant", m)}
            </option>
          ))}
        </select>
        <label htmlFor="rem-journal">{tl("Note du jour")}</label>
        <select id="rem-journal" value={reminders.journalAt} onChange={(e) => setReminders({ journalAt: e.target.value })}>
          {JOURNAL_REMINDER_CHOICES.map((h) => (
            <option key={h} value={h}>
              {h ? tl("À {0} h si elle n'est pas encore créée", Number(h.slice(0, 2))) : tl("Pas de rappel")}
            </option>
          ))}
        </select>
      </div>
      <p className="muted small">{tl("Notifications du système, même fenêtre fermée si Carnet reste actif (Paramètres → Général).")}</p>
      <div className="row">
        <button className="btn small" onClick={() => void testReminder((t) => useApp.getState().toast(t))}>
          {tl("Envoyer une notification d'essai")}
        </button>
      </div>
    </section>
  );
}

function JournalSettings() {
  const pages = useApp((s) => s.pages);
  const templates = pageTemplates(pages).filter((p) => p.kind === "document" && !p.isLocked);
  const [tpl, setTpl] = useState(() => getJournalTemplate() ?? "");
  return (
    <section className="card">
      <h3>{tl("Note du jour")}</h3>
      <div className="form-grid">
        <label htmlFor="journal-tpl">{tl("Modèle")}</label>
        <select
          id="journal-tpl"
          value={templates.some((t) => t.id === tpl) ? tpl : ""}
          onChange={(e) => {
            setTpl(e.target.value);
            setJournalTemplate(e.target.value || null);
          }}
        >
          <option value="">{tl("Journal (intégré)")}</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {iconText(t.icon)}
              {t.title.trim() || tl("Sans titre")}
            </option>
          ))}
        </select>
      </div>
      <p className="muted small">
        {tl("Utilisé pour chaque nouvelle note du jour. Pour créer ton modèle : menu d'une page → « Utiliser comme modèle ». Les flèches en haut d'une note du jour passent à la veille ou au lendemain.")}
      </p>
    </section>
  );
}

function SidebarSettings() {
  const { sidebar: layout, setSidebar, resetSidebar } = usePrefs();
  const { sidebarWanted, setSidebarWanted } = useApp();
  return (
    <>
      <section className="card">
        <h3>{tl("Modules")}</h3>
        <p className="muted small">{tl("Coche ce que tu veux voir et range-le avec les flèches. Clic droit sur un module de la barre pour le masquer directement.")}</p>
        {(Object.keys(ZONE_LABELS) as SidebarZone[]).map((zone) => {
          const ids = zoneModules(layout, zone);
          return (
            <div key={zone} className="mod-zone">
              <div className="field-label">{ZONE_LABELS[zone]}</div>
              {ids.map((id, i) => {
                const m = moduleDef(id);
                const shown = !layout.hidden.includes(id);
                return (
                  <div key={id} className={`mod-row${shown ? "" : " off"}`}>
                    <label className="check grow">
                      <input type="checkbox" checked={shown} onChange={(e) => setSidebar(toggleModule(layout, id, e.target.checked))} />
                      <Icon name={m.icon} size={15} className="mod-ico" />
                      <span className="mod-label">{m.label}</span>
                      <span className="muted small">{m.hint}</span>
                    </label>
                    <button className="icon-btn tiny" title={tl("Monter")} disabled={i === 0} onClick={() => setSidebar(moveModule(layout, id, -1))}>
                      <Icon name="arrowUp" size={13} />
                    </button>
                    <button
                      className="icon-btn tiny"
                      title={tl("Descendre")}
                      disabled={i === ids.length - 1}
                      onClick={() => setSidebar(moveModule(layout, id, 1))}
                    >
                      <Icon name="arrowDown" size={13} />
                    </button>
                  </div>
                );
              })}
              {zone === "bottom" && (
                <div className="mod-row fixed">
                  <label className="check grow">
                    <input type="checkbox" checked disabled />
                    <Icon name="settings" size={15} className="mod-ico" />
                    <span className="mod-label">{tl("Paramètres")}</span>
                    <span className="muted small">{tl("Toujours visible")}</span>
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </section>
      <section className="card">
        <h3>{tl("Affichage")}</h3>
        <label className="check">
          <input type="checkbox" checked={layout.taskBadge} onChange={(e) => setSidebar({ ...layout, taskBadge: e.target.checked })} />
          {tl("Pastille des tâches en retard ou pour aujourd'hui")}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={layout.categoryCounts}
            onChange={(e) => setSidebar({ ...layout, categoryCounts: e.target.checked })}
          />
          {tl("Nombre d'éléments à côté des catégories")}
        </label>
        <label className="check">
          <input type="checkbox" checked={!sidebarWanted} onChange={(e) => setSidebarWanted(!e.target.checked)} />
          {tl("Replier la barre (elle apparaît au survol du bord gauche)")} {shortcutLabel("sidebar") && <kbd>{shortcutLabel("sidebar")}</kbd>}
        </label>
        <div className="row">
          <button className="btn small ghost" onClick={resetSidebar}>
            <Icon name="refresh" size={13} /> {tl("Rétablir la disposition par défaut")}
          </button>
        </div>
      </section>
    </>
  );
}

function HomeSettings() {
  const { homeHidden, setHomeBlock } = usePrefs();
  return (
    <section className="card">
      <h3>{tl("Blocs de l'accueil")}</h3>
      {HOME_BLOCKS.map((b) => (
        <label key={b.id} className="check">
          <input type="checkbox" checked={!homeHidden.includes(b.id)} onChange={(e) => setHomeBlock(b.id, e.target.checked)} />
          {b.label}
        </label>
      ))}
    </section>
  );
}

function About() {
  const [version, setVersion] = useState("");
  useEffect(() => {
    getVersion().then(setVersion).catch(() => setVersion(""));
  }, []);
  return (
    <>
    <section className="card">
      <h3>
        {tl("Carnet")}<span className="brand-dot">.</span> {version && <span className="muted">version {version}</span>}
      </h3>
      <p className="muted small">{tl("Notes locales, chiffrables et sans compte. Logiciel libre sous licence MIT.")}</p>
      <div className="row">
        <button className="btn" onClick={() => openUrl("https://github.com/Ben-Jii35/Carnet.").catch(() => undefined)}>
          {tl("Code source sur GitHub")}
        </button>
      </div>
    </section>
    <UpdatesSection />
    <VaultStats />
    </>
  );
}

function UpdatesSection() {
  const { checkUpdates, setCheckUpdates } = usePrefs();
  const { latest, check } = useUpdates();
  const { toast, fail } = useApp();
  const [busy, setBusy] = useState(false);
  const now = async () => {
    setBusy(true);
    try {
      if (!(await check())) toast(tl("Carnet est à jour."));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <h3>{tl("Mises à jour")}</h3>
      {latest && (
        <p>
          <strong>{tl("La version {0} est disponible.", latest)}</strong> {tl("Quitte Carnet avant de l'installer.")}
        </p>
      )}
      <label className="check">
        <input type="checkbox" checked={checkUpdates} onChange={(e) => setCheckUpdates(e.target.checked)} />
        {tl("Me prévenir quand une nouvelle version existe")}
      </label>
      <p className="muted small">{tl("Carnet lit la liste des versions sur GitHub au lancement, puis une fois par jour. Il n'envoie rien de tes notes et n'installe rien tout seul.")}</p>
      <div className="row">
        {latest && (
          <button className="btn primary" onClick={() => openUrl(RELEASES_URL).catch(fail)}>
            {tl("Télécharger")}
          </button>
        )}
        <button className="btn" disabled={busy} onClick={() => void now()}>
          {tl("Vérifier maintenant")}
        </button>
      </div>
    </section>
  );
}

/** Quelques chiffres sur le coffre ouvert. */
function VaultStats() {
  const pages = useApp((s) => s.pages);
  const tasks = useAgenda((s) => s.tasks);
  const stats = useMemo(() => {
    const alive = pages.filter((p) => p.trashedAt === null && !p.isTemplate);
    const n = (k: string) => alive.filter((p) => p.kind === k).length;
    const done = tasks.filter((t) => t.done).length;
    const oldest = alive.reduce((m, p) => (p.createdAt && p.createdAt < m ? p.createdAt : m), Date.now());
    return [
      [tl("Pages"), n("document")],
      [tl("Dossiers"), n("folder")],
      [tl("Bases de données"), n("database")],
      [tl("Dessins et cartes"), n("drawing") + n("mindmap")],
      [tl("Dossiers de code"), n("code")],
      [tl("Tâches terminées"), `${done} / ${tasks.length}`],
      [tl("Favoris"), alive.filter((p) => p.isFavorite).length],
      [tl("Première page"), new Date(oldest).toLocaleDateString(locale(), { month: "short", year: "numeric" })],
    ] as [string, string | number][];
  }, [pages, tasks]);
  return (
    <section className="card">
      <h3>{tl("Ce coffre en chiffres")}</h3>
      <div className="vault-stats">
        {stats.map(([label, value]) => (
          <div key={label} className="vault-stat">
            <strong>{value}</strong>
            <span className="muted small">{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, l]) => (
        <button key={v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Appearance() {
  const { config, setTheme } = useApp();
  const { appearance: a, setAppearance } = usePrefs();
  return (
    <section className="card">
      <h3>{tl("Apparence")}</h3>
      <div className="appearance-grid">
        <span>{tl("Thème")}</span>
        <Seg<Theme>
          value={config.theme ?? "system"}
          onChange={setTheme}
          options={[
            ["system", tl("Système")],
            ["light", tl("Clair")],
            ["dark", tl("Sombre")],
          ]}
        />
        <span>{tl("Langue")}</span>
        <Seg<LangPref>
          value={langPref()}
          onChange={setLangPref}
          options={[
            ["system", tl("Système")],
            ["fr", "Français"],
            ["en", "English"],
          ]}
        />
        <span>{tl("Couleur d'accent")}</span>
        <div className="accent-row" role="radiogroup" aria-label={tl("Couleur d'accent")}>
          {ACCENTS.map((x) => (
            <button
              key={x.id}
              role="radio"
              aria-checked={a.accent === x.id}
              title={x.label}
              className={`accent-swatch${a.accent === x.id ? " on" : ""}`}
              style={{ ["--sw" as string]: x.color }}
              onClick={() => setAppearance({ accent: x.id })}
            >
              {a.accent === x.id && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
        <span>{tl("Taille du texte")}</span>
        <Seg<TextSize>
          value={a.textSize}
          onChange={(textSize) => setAppearance({ textSize })}
          options={[
            ["small", tl("Petite")],
            ["normal", tl("Normale")],
            ["large", tl("Grande")],
          ]}
        />
        <span>{tl("Largeur des pages")}</span>
        <Seg<PageWidth>
          value={a.pageWidth}
          onChange={(pageWidth) => setAppearance({ pageWidth })}
          options={[
            ["narrow", tl("Étroite")],
            ["normal", tl("Normale")],
            ["wide", tl("Large")],
          ]}
        />
        <span>{tl("Police des pages")}</span>
        <Seg<EditorFont>
          value={a.editorFont}
          onChange={(editorFont) => setAppearance({ editorFont })}
          options={[
            ["sans", tl("Sans serif")],
            ["serif", "Serif"],
            ["mono", tl("Machine à écrire")],
          ]}
        />
        <span>{tl("Ligne sous le titre")}</span>
        <Seg<"on" | "off">
          value={a.titleRule ? "on" : "off"}
          onChange={(v) => setAppearance({ titleRule: v === "on" })}
          options={[
            ["on", tl("Affichée")],
            ["off", tl("Masquée")],
          ]}
        />
      </div>
    </section>
  );
}

function VaultSection() {
  const { vault, config, changeVault, fail, toast } = useApp();
  const [name, setName] = useState(vault?.name ?? "");
  if (!vault) return null;
  return (
    <section className="card">
      <h3>{tl("Coffre")}</h3>
      <label className="field">
        <span>{tl("Nom")}</span>
        <div className="row">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <button
            className="btn"
            disabled={!name.trim() || name === vault.name}
            onClick={() =>
              api
                .vaultRename(name)
                .then((v) => {
                  useApp.setState({ vault: v });
                  toast(tl("Coffre renommé"));
                })
                .catch(fail)
            }
          >
            {tl("Renommer")}
          </button>
        </div>
      </label>
      <p className="muted small">
        {tl("Emplacement :")} <code>{vault.path}</code>
      </p>
      <div className="row">
        <button className="btn" onClick={() => revealItemInDir(`${vault.path}`).catch(fail)}>
          {tl("Ouvrir le dossier")}
        </button>
        <button className="btn" onClick={() => changeVault()}>
          {tl("Changer de coffre…")}
        </button>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={!!config.askOnStart}
          onChange={(e) => {
            const ask = e.target.checked;
            api
              .setAskOnStart(ask)
              .then(() => useApp.setState((s) => ({ config: { ...s.config, askOnStart: ask } })))
              .catch(fail);
          }}
        />
        <span>{tl("Au démarrage, demander quel coffre ouvrir")}</span>
      </label>
    </section>
  );
}

function PortabilitySection() {
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<unknown>) => async () => {
    setBusy(true);
    try {
      await f();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <h3>{tl("Exporter et importer")}</h3>
      <p className="muted small">
        {tl("Tes notes restent à toi : exporte tout le coffre (pages en Markdown, bases en CSV, dessins en SVG, dossiers de code tels quels, images et arborescence comprises), ou importe un dossier depuis Notion (archive .zip), Obsidian ou un autre outil. Les pages verrouillées ne sont jamais exportées en clair.")}
      </p>
      <div className="row wrap">
        <button className="btn" disabled={busy} onClick={run(exportVault)}>
          <Icon name="download" size={14} /> {tl("Exporter tout le coffre…")}
        </button>
        <button className="btn" disabled={busy} onClick={() => openImportDialog()}>
          <Icon name="upload" size={14} /> {tl("Importer (Notion, Obsidian, Markdown)…")}
        </button>
      </div>
    </section>
  );
}

function BackupSection() {
  const { vault, setVault, fail, toast } = useApp();
  const [s, setS] = useState<BackupSettings | null>(vault?.settings.backup ?? null);
  // Unité gardée à part : elle ne doit pas changer pendant la saisie du nombre.
  const [unit, setUnit] = useState<BackupUnit>(() => bestUnit(s?.intervalMinutes ?? 0));
  const [list, setList] = useState<BackupEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [backupPages, setBackupPages] = useState<BackupPage[] | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<{ path: string; locked: boolean } | null>(null);

  const load = useCallback(() => api.backupList().then(setList).catch(fail), [fail]);
  useEffect(() => void load(), [load]);

  if (!vault || !s) return null;
  const every = s.intervalMinutes / UNIT_MINUTES[unit];

  const save = (next: BackupSettings) => {
    setS(next);
    api
      .backupSettingsSet(next)
      .then((v) => {
        useApp.setState({ vault: v });
        load();
      })
      .catch(fail);
  };

  const now = async () => {
    setBusy(true);
    try {
      await flushAll();
      const b = await api.backupNow();
      toast(tl("Sauvegarde créée : {0}", b.fileName));
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const askRestore = (path: string) =>
    api
      .backupNeedsPassword(path)
      .then((locked) => setRestoreTarget({ path, locked }))
      .catch(fail);

  const restore = async (password?: string) => {
    if (!restoreTarget) return;
    await flushAll();
    const v = await api.backupRestore(restoreTarget.path, password);
    await setVault(v);
    toast(tl("Sauvegarde restaurée. L'état précédent a été sauvegardé juste avant."));
  };

  const pickPage = async (password?: string) => {
    if (!restoreTarget) return;
    await flushAll();
    setBackupPages(await api.backupPagesOpen(restoreTarget.path, password));
  };

  const pickArchive = async () => {
    const f = await open({ title: tl("Restaurer une sauvegarde"), filters: [{ name: tl("Sauvegarde Carnet"), extensions: ["zip", "carnet"] }] });
    if (typeof f === "string") await askRestore(f);
  };

  const pickDir = async () => {
    const d = await open({ directory: true, title: tl("Dossier des sauvegardes") });
    if (typeof d === "string") save({ ...s, directory: d });
  };

  return (
    <section className="card">
      <h3>{tl("Sauvegardes")}</h3>
      <label className="check">
        <input type="checkbox" checked={s.enabled} onChange={(e) => save({ ...s, enabled: e.target.checked })} />
        {tl("Sauvegarde automatique")}
      </label>
      <fieldset disabled={!s.enabled} className="stack">
        <div className="form-grid wide">
          <label htmlFor="backup-every">{tl("Toutes les")}</label>
          <div className="row wrap">
            <div className="row form-field">
              <input
                id="backup-every"
                type="number"
                min={0}
                className="narrow"
                value={every}
                aria-label={tl("Fréquence des sauvegardes")}
                onChange={(e) => save({ ...s, intervalMinutes: Math.max(0, Math.round(Number(e.target.value)) || 0) * UNIT_MINUTES[unit] })}
              />
              <select
                value={unit}
                aria-label={tl("Unité de la fréquence")}
                onChange={(e) => {
                  const u = e.target.value as BackupUnit;
                  setUnit(u);
                  save({ ...s, intervalMinutes: every * UNIT_MINUTES[u] });
                }}
              >
                {BACKUP_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {tl(u)}
                  </option>
                ))}
              </select>
            </div>
            <span className="muted small">{tl("(0 = désactivé)")}</span>
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={s.onClose} onChange={(e) => save({ ...s, onClose: e.target.checked })} />
          {tl("Sauvegarder aussi à la fermeture de l'application")}
        </label>
      </fieldset>
      <div className="form-grid wide">
        <label htmlFor="backup-keep">{tl("Conserver les")}</label>
        <div className="row wrap">
          <input
            id="backup-keep"
            type="number"
            min={1}
            className="narrow"
            value={s.keep}
            onChange={(e) => save({ ...s, keep: Math.max(1, Number(e.target.value) || 1) })}
          />
          <span>{tl("dernières sauvegardes")}</span>
        </div>
        <span className="form-label">{tl("Dossier")}</span>
        <div className="row wrap">
          <code className="backup-dir">{s.directory || `${vault.path}/backups`}</code>
          <button className="btn small" onClick={pickDir}>
            {tl("Changer…")}
          </button>
          {s.directory && (
            <button className="btn small ghost" onClick={() => save({ ...s, directory: null })}>
              {tl("Par défaut")}
            </button>
          )}
        </div>
      </div>
      <BackupLock />
      <div className="row">
        <button className="btn primary" onClick={now} disabled={busy}>
          {tl("Sauvegarder maintenant")}
        </button>
        <button className="btn" onClick={pickArchive} disabled={busy}>
          {tl("Restaurer depuis un fichier…")}
        </button>
      </div>
      {list.length > 0 && (
        <ul className="list">
          {list.map((b) => (
            <li key={b.path} className="list-row">
              <span>
                {fmtDate(b.createdAt)} <span className="muted small">· {fmtSize(b.size)}</span>
                {b.protected && (
                  <span className="backup-lock" title={tl("Protégée par un mot de passe")}>
                    <Icon name="lock" size={12} />
                  </span>
                )}
              </span>
              <button className="btn small" disabled={busy} onClick={() => void askRestore(b.path)}>
                {tl("Restaurer")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {restoreTarget && <RestoreDialog locked={restoreTarget.locked} onRestore={restore} onPickPage={pickPage} onClose={() => setRestoreTarget(null)} />}
      {backupPages && <BackupPagesDialog pages={backupPages} onClose={() => setBackupPages(null)} />}
    </section>
  );
}

function SecuritySection() {
  const { vault, unlocked, relockAll, fail } = useApp();
  if (!vault) return null;
  const openPages = [...unlocked].filter((id) => id !== NOTES_LOCK).length;
  const minutes = vault.settings.security?.autoLockMinutes ?? 10;
  const save = (autoLockMinutes: number) =>
    api
      .securitySettingsSet({ autoLockMinutes })
      .then((v) => useApp.setState({ vault: v }))
      .catch(fail);
  return (
    <section className="card">
      <h3>{tl("Pages verrouillées")}</h3>
      <div className="row wrap">
        <span>{tl("Reverrouiller après")}</span>
        <input
          type="number"
          min={0}
          className="narrow"
          aria-label={tl("Reverrouiller après (minutes)")}
          value={minutes}
          onChange={(e) => save(Math.max(0, Math.round(Number(e.target.value) || 0)))}
        />
        <span>{tl("minutes d'inactivité")}</span>
        <span className="muted small">{tl("(0 = seulement à la fermeture)")}</span>
      </div>
      <div className="row wrap">
        <button className="btn" disabled={unlocked.size === 0} onClick={() => relockAll().catch(fail)}>
          {tl("Tout reverrouiller maintenant")}
        </button>
        <span className="muted small">
          {openPages === 0 ? tl("Aucune page déverrouillée.") : tl("{0} page(s) déverrouillée(s) pour cette session.", openPages)}
          {unlocked.has(NOTES_LOCK) && ` ${tl("Mot de passe commun entré.")}`}
        </span>
      </div>
      <p className="muted small">
        {tl("Le contenu d'une page verrouillée est chiffré sur le disque (Argon2id + XChaCha20-Poly1305). Sans son mot de passe, il est irrécupérable.")}
      </p>
    </section>
  );
}

function TrashAutoSection() {
  const vault = useApp((s) => s.vault);
  const [days, setDays] = useState(() => (vault ? getTrashAuto(vault.id) : 0));
  if (!vault) return null;
  return (
    <section className="card">
      <h3>{tl("Corbeille")}</h3>
      <div className="form-grid">
        <label htmlFor="trash-auto">{tl("Vider automatiquement")}</label>
        <select
          id="trash-auto"
          value={days}
          onChange={(e) => {
            const n = Number(e.target.value);
            setDays(n);
            setTrashAuto(vault.id, n);
          }}
        >
          {TRASH_AUTO_CHOICES.map((d) => (
            <option key={d} value={d}>
              {d === 0 ? tl("Jamais") : tl("Après {0} jours", d)}
            </option>
          ))}
        </select>
      </div>
      <p className="muted small">{tl("Vérifié à l'ouverture du coffre. Une page effacée de la corbeille ne peut plus être restaurée (sauf depuis une sauvegarde).")}</p>
    </section>
  );
}

function Maintenance() {
  const { fail, toast } = useApp();
  const [report, setReport] = useState<CleanupReport | null>(null);
  const issues = report
    ? report.untrackedFiles.length + report.missingFiles.length + report.orphanedFiles.length + report.brokenRefs.length
    : 0;
  return (
    <section className="card">
      <h3>{tl("Nettoyage des fichiers")}</h3>
      <p className="muted small">
        {tl("Vérifie la cohérence entre la base et le dossier")} <code>files/</code> {tl(": fichiers orphelins, fichiers inconnus, fichiers manquants et références cassées.")}
      </p>
      <div className="row">
        <button className="btn" onClick={() => api.filesScan().then(setReport).catch(fail)}>
          {tl("Analyser")}
        </button>
        {report && issues > 0 && (
          <button
            className="btn primary"
            onClick={() =>
              api
                .filesCleanup()
                .then(() => api.filesScan())
                .then((r) => {
                  setReport(r);
                  toast(tl("Nettoyage terminé"));
                })
                .catch(fail)
            }
          >
            {tl("Nettoyer")}
          </button>
        )}
      </div>
      {report && (
        <ul className="report">
          <li>{tl("Fichiers inutilisés :")} {report.orphanedFiles.length}</li>
          <li>
            {tl("Fichiers inconnus de la base :")} {report.untrackedFiles.length}
            {report.untrackedFiles.length > 0 && <span className="muted small"> {tl("(déplacés dans backups/ au nettoyage)")}</span>}
          </li>
          <li>{tl("Fichiers manquants sur le disque :")} {report.missingFiles.length}</li>
          <li>
            {tl("Références cassées :")} {report.brokenRefs.length}
            {report.brokenRefs.map((r) => (
              <div key={r.pageId + r.fileId} className="muted small">
                · {r.pageTitle || tl("Sans titre")} → {r.fileId.slice(0, 12)}…
              </div>
            ))}
          </li>
        </ul>
      )}
    </section>
  );
}
