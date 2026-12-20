import { open } from "@tauri-apps/plugin-dialog";
import { openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import { getVersion } from "@tauri-apps/api/app";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../../api";
import type { BackupEntry, BackupSettings, CleanupReport, Theme } from "../../api/types";
import { useApp, type SettingsTab } from "../../stores/app";
import { useAgenda } from "../../stores/agenda";
import {
  ACCENTS,
  HOME_BLOCKS,
  ZONE_LABELS,
  EVENT_REMINDER_CHOICES,
  JOURNAL_REMINDER_CHOICES,
  moduleDef,
  moveModule,
  toggleModule,
  usePrefs,
  zoneModules,
  type EditorFont,
  type PageWidth,
  type SidebarZone,
  type TextSize,
} from "../../stores/prefs";
import { testReminder } from "../../stores/reminders";
import { getTrashAuto, setTrashAuto, TRASH_AUTO_CHOICES } from "../../stores/trashAuto";
import { Icon, type IconName } from "../common/Icon";
import { AiSettings } from "./AiSettings";
import { ClipperSettings } from "./ClipperSettings";
import { CategoriesSettings } from "../categories/CategoriesSettings";
import { flushAll } from "../editor/autosave";
import { ExperimentalSettings } from "../../experimental/sync/SyncSettings";
import { exportVault } from "../../stores/vaultExport";
import { openImportDialog } from "../common/ImportDialog";
import { getJournalTemplate, setJournalTemplate } from "../../stores/journal";
import { Confirm } from "../common/Modal";
import { GLOBAL_SHORTCUT_LABEL } from "../../stores/globalShortcut";

type Unit = "minutes" | "heures" | "jours";
const UNIT_MIN: Record<Unit, number> = { minutes: 1, heures: 60, jours: 1440 };

function splitInterval(min: number): { n: number; unit: Unit } {
  if (min > 0 && min % 1440 === 0) return { n: min / 1440, unit: "jours" };
  if (min > 0 && min % 60 === 0) return { n: min / 60, unit: "heures" };
  return { n: min, unit: "minutes" };
}

const fmtDate = (ms: number) => new Date(ms).toLocaleString("fr-FR");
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
      <nav className="settings-nav" aria-label="Catégories des paramètres">
        <h1>Paramètres</h1>
        <div className="settings-search">
          <Icon name="search" size={14} />
          <input
            value={query}
            placeholder="Chercher un réglage"
            aria-label="Chercher un réglage"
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
              <h4 className="side-heading">{g}</h4>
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
        {matches.length === 0 && <p className="muted small pad">Aucun réglage ne correspond.</p>}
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
    label: "Général",
    icon: "settings",
    group: "Application",
    description: "Thème, couleur, taille du texte, police, écriture et démarrage.",
    keywords: "typographie guillemets ecriture apparence theme clair sombre systeme couleur accent taille texte police largeur demarrage ouverture derniere page raccourci global capture rapide orthographe correcteur fautes machine a ecrire focus defilement",
    Component: () => (
      <>
        <Appearance />
        <Writing />
        <Startup />
      </>
    ),
  },
  {
    id: "sidebar",
    label: "Barre latérale",
    icon: "panelLeft",
    group: "Application",
    description: "Choisis les modules affichés, leur ordre et le comportement de la barre.",
    keywords: "modules masquer cacher ordre reorganiser taches calendrier favoris categories corbeille epingler replier",
    Component: SidebarSettings,
  },
  {
    id: "home",
    label: "Accueil",
    icon: "home",
    group: "Application",
    description: "Les blocs affichés sur la page d'accueil et la note du jour.",
    keywords: "tableau de bord recents aujourd'hui favoris creation rapide note du jour journal modele",
    Component: () => (
      <>
        <HomeSettings />
        <JournalSettings />
      </>
    ),
  },
  {
    id: "reminders",
    label: "Rappels",
    icon: "clock",
    group: "Application",
    description: "Notifications pour les tâches, les événements et la note du jour.",
    keywords: "notification rappel alerte alarme tache evenement minutes avant",
    Component: RemindersSettings,
  },
  {
    id: "shortcuts",
    label: "Raccourcis clavier",
    icon: "keyboard",
    group: "Application",
    description: "Les raccourcis disponibles partout dans Carnet.",
    keywords: "clavier touches ctrl commande",
    Component: Shortcuts,
  },
  {
    id: "vault",
    label: "Coffre et sauvegardes",
    icon: "folder",
    group: "Coffre",
    description: "Nom et emplacement du coffre, sauvegardes automatiques et nettoyage des fichiers.",
    keywords: "corbeille vider automatiquement renommer dossier sauvegarde restaurer backup nettoyage fichiers orphelins export import markdown obsidian notion",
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
    label: "Catégories et propriétés",
    icon: "tag",
    group: "Coffre",
    description: "Étiquettes de couleur et champs libres des pages.",
    keywords: "categories etiquettes couleurs proprietes champs",
    Component: CategoriesSettings,
  },
  {
    id: "security",
    label: "Pages verrouillées",
    icon: "lock",
    group: "Coffre",
    description: "Chiffrement des pages et reverrouillage automatique.",
    keywords: "securite mot de passe verrou chiffrement",
    Component: SecuritySection,
  },
  {
    id: "ai",
    label: "Assistant IA",
    icon: "sparkle",
    group: "Avancé",
    description: "Fournisseurs d'IA (API ou modèle local) et clés.",
    keywords: "ia intelligence artificielle api cle modele ollama openai anthropic",
    Component: AiSettings,
  },
  {
    id: "clipper",
    label: "Web clipper",
    icon: "link",
    group: "Avancé",
    description: "Enregistrer une page web dans Carnet, depuis son adresse ou le navigateur.",
    keywords: "web clipper page internet article navigateur extension firefox chrome url lien enregistrer",
    Component: ClipperSettings,
  },
  {
    id: "experimental",
    label: "Expérimental",
    icon: "refresh",
    group: "Avancé",
    description: "Fonctions en test, comme la synchro entre appareils.",
    keywords: "synchro synchronisation appareils telephone mobile android webdav syncthing dropbox drive nextcloud test beta",
    Component: ExperimentalSettings,
  },
  {
    id: "about",
    label: "À propos",
    icon: "info",
    group: "Avancé",
    description: "Version, licence et code source.",
    keywords: "version licence github open source statistiques chiffres",
    Component: About,
  },
];

function Writing() {
  const { typography, setTypography, globalShortcut, setGlobalShortcut, spellcheck, setSpellcheck, typewriter, setTypewriter } = usePrefs();
  return (
    <>
    <section className="card">
      <h3>Écriture</h3>
      <label className="check">
        <input type="checkbox" checked={typography} onChange={(e) => setTypography(e.target.checked)} />
        Typographie française automatique
      </label>
      <p className="muted small">
        Guillemets « » à la place de "", tiret long avec --, … avec trois points et espace insécable avant ? ! ; :. Retour arrière juste après annule.
      </p>
      <label className="check">
        <input type="checkbox" checked={spellcheck} onChange={(e) => setSpellcheck(e.target.checked)} />
        Souligner les fautes d'orthographe
      </label>
      <p className="muted small">Correcteur du système, en français. Il ne s'applique qu'aux pages ouvertes après le changement.</p>
      <label className="check">
        <input type="checkbox" checked={typewriter} onChange={(e) => setTypewriter(e.target.checked)} />
        Défilement machine à écrire en mode focus
      </label>
      <p className="muted small">La ligne que tu écris reste au milieu de l'écran (mode focus : Ctrl Maj F).</p>
    </section>
    <section className="card">
      <h3>Capture rapide</h3>
      <label className="check">
        <input type="checkbox" checked={globalShortcut} onChange={(e) => setGlobalShortcut(e.target.checked)} />
        Raccourci global <kbd>{GLOBAL_SHORTCUT_LABEL}</kbd>
      </label>
      <p className="muted small">
        Depuis n'importe quelle application, fait apparaître Carnet avec la palette ouverte : tape une note, une tâche ou une page, puis Entrée. Carnet doit
        être lancé.
      </p>
    </section>
    </>
  );
}

function Startup() {
  const { startView, setStartView } = usePrefs();
  return (
    <section className="card">
      <h3>Au démarrage</h3>
      <div className="segmented">
        <button className={startView === "home" ? "on" : ""} onClick={() => setStartView("home")}>
          Afficher l'accueil
        </button>
        <button className={startView === "last" ? "on" : ""} onClick={() => setStartView("last")}>
          Reprendre la dernière page
        </button>
        <button className={startView === "journal" ? "on" : ""} onClick={() => setStartView("journal")}>
          Ouvrir la note du jour
        </button>
      </div>
      <p className="muted small">S'applique aussi quand tu changes de coffre.</p>
    </section>
  );
}

function RemindersSettings() {
  const { reminders, setReminders } = usePrefs();
  return (
    <section className="card">
      <h3>Rappels</h3>
      <label className="check">
        <input type="checkbox" checked={reminders.tasks} onChange={(e) => setReminders({ tasks: e.target.checked })} />
        Prévenir quand une tâche arrive à son heure
      </label>
      <div className="form-grid">
        <label htmlFor="rem-events">Événements</label>
        <select id="rem-events" value={reminders.eventsBefore} onChange={(e) => setReminders({ eventsBefore: Number(e.target.value) })}>
          {EVENT_REMINDER_CHOICES.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? "Pas de rappel" : m === 60 ? "1 heure avant" : `${m} minutes avant`}
            </option>
          ))}
        </select>
        <label htmlFor="rem-journal">Note du jour</label>
        <select id="rem-journal" value={reminders.journalAt} onChange={(e) => setReminders({ journalAt: e.target.value })}>
          {JOURNAL_REMINDER_CHOICES.map((h) => (
            <option key={h} value={h}>
              {h ? `À ${Number(h.slice(0, 2))} h si elle n'est pas encore créée` : "Pas de rappel"}
            </option>
          ))}
        </select>
      </div>
      <p className="muted small">Notifications du système, envoyées seulement quand Carnet est ouvert. Seules les tâches avec une heure sont rappelées.</p>
      <div className="row">
        <button className="btn small" onClick={() => void testReminder((t) => useApp.getState().toast(t))}>
          Envoyer une notification d'essai
        </button>
      </div>
    </section>
  );
}

function JournalSettings() {
  const pages = useApp((s) => s.pages);
  const templates = pages.filter((p) => p.isTemplate && p.trashedAt === null && p.kind === "document" && !p.isLocked);
  const [tpl, setTpl] = useState(() => getJournalTemplate() ?? "");
  return (
    <section className="card">
      <h3>Note du jour</h3>
      <div className="form-grid">
        <label htmlFor="journal-tpl">Modèle</label>
        <select
          id="journal-tpl"
          value={templates.some((t) => t.id === tpl) ? tpl : ""}
          onChange={(e) => {
            setTpl(e.target.value);
            setJournalTemplate(e.target.value || null);
          }}
        >
          <option value="">Journal (intégré)</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.icon ? `${t.icon} ` : ""}
              {t.title.trim() || "Sans titre"}
            </option>
          ))}
        </select>
      </div>
      <p className="muted small">
        Utilisé pour chaque nouvelle note du jour. Pour créer ton modèle : menu d'une page → « Utiliser comme modèle ». Les flèches en haut d'une
        note du jour passent à la veille ou au lendemain.
      </p>
    </section>
  );
}

function SidebarSettings() {
  const { sidebar: layout, setSidebar, resetSidebar } = usePrefs();
  const { sidebarPinned, toggleSidebar } = useApp();
  return (
    <>
      <section className="card">
        <h3>Modules</h3>
        <p className="muted small">Coche ce que tu veux voir et range-le avec les flèches. Clic droit sur un module de la barre pour le masquer directement.</p>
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
                    <button className="icon-btn tiny" title="Monter" disabled={i === 0} onClick={() => setSidebar(moveModule(layout, id, -1))}>
                      <Icon name="arrowUp" size={13} />
                    </button>
                    <button
                      className="icon-btn tiny"
                      title="Descendre"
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
                    <span className="mod-label">Paramètres</span>
                    <span className="muted small">Toujours visible</span>
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </section>
      <section className="card">
        <h3>Affichage</h3>
        <label className="check">
          <input type="checkbox" checked={layout.taskBadge} onChange={(e) => setSidebar({ ...layout, taskBadge: e.target.checked })} />
          Pastille des tâches en retard ou pour aujourd'hui
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={layout.categoryCounts}
            onChange={(e) => setSidebar({ ...layout, categoryCounts: e.target.checked })}
          />
          Nombre d'éléments à côté des catégories
        </label>
        <label className="check">
          <input type="checkbox" checked={!sidebarPinned} onChange={toggleSidebar} />
          Replier la barre (elle apparaît au survol du bord gauche) <kbd>Ctrl \</kbd>
        </label>
        <div className="row">
          <button className="btn small ghost" onClick={resetSidebar}>
            <Icon name="refresh" size={13} /> Rétablir la disposition par défaut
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
      <h3>Blocs de l'accueil</h3>
      {HOME_BLOCKS.map((b) => (
        <label key={b.id} className="check">
          <input type="checkbox" checked={!homeHidden.includes(b.id)} onChange={(e) => setHomeBlock(b.id, e.target.checked)} />
          {b.label}
        </label>
      ))}
    </section>
  );
}

const SHORTCUTS: [string, string][] = [
  ["Ctrl K", "Rechercher dans le coffre"],
  ["Ctrl N", "Nouvelle page"],
  ["Ctrl ,", "Ouvrir les paramètres"],
  ["Ctrl /", "Afficher ces raccourcis"],
  ["Ctrl \\", "Afficher ou replier la barre latérale"],
  ["Ctrl J", "Assistant IA sur la page"],
  ["Ctrl Maj O", "Sommaire et statistiques de la page"],
  ["Ctrl F", "Rechercher dans la page"],
  ["Ctrl Maj V", "Coller sans mise en forme"],
  ["Ctrl Maj L", "Lecture seule de la page (activer / désactiver)"],
  ["Ctrl H", "Rechercher et remplacer dans la page"],
  ["Ctrl Maj F", "Mode focus (Échap pour quitter)"],
  ["Ctrl [ / Ctrl ]", "Page précédente / suivante (aussi Alt ← / Alt → et boutons de la souris)"],
  ["Ctrl Maj J", "Note du jour"],
  ["Ctrl Maj G", "Graphe des pages"],
  ["← → / A / M / S / N", "Calendrier : période précédente / suivante, aujourd'hui, mois, semaine, nouvel événement"],
  ["↑ ↓ / Espace / Suppr / N", "Tâches : parcourir, cocher, supprimer, nouvelle tâche"],
  ["/", "Menu des blocs dans l'éditeur"],
  ["@", "Lier une autre page ou une date (@demain, @25 déc)"],
  [":cafe", "Insérer un emoji"],
  ["↑ ↓ → ← / F2", "Parcourir l'arborescence des pages, renommer"],
  ["Ctrl + clic", "Ouvrir un lien web dans le navigateur"],
  ["Alt ↑ / Alt ↓", "Monter / descendre le bloc ou l'élément de liste"],
  ["Ctrl Maj D", "Dupliquer le bloc"],
  ["Ctrl Entrée", "Cocher / décocher la case"],
  ["Ctrl B / Ctrl I / Ctrl U", "Gras, italique, souligné"],
  ["Ctrl Maj H", "Surligner la sélection"],
  ["Ctrl E", "Code dans le texte"],
  ["Ctrl Z / Ctrl Y", "Annuler / rétablir (carte mentale)"],
];

function Shortcuts() {
  return (
    <section className="card">
      <ul className="shortcut-list">
        {SHORTCUTS.map(([k, l]) => (
          <li key={k}>
            <span>{l}</span>
            <span className="keys">
              {k.split(" ").map((p, i) => (p === "/" && i > 0 ? <span key={i}> / </span> : <kbd key={i}>{p}</kbd>))}
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small">Sur macOS, Ctrl correspond à ⌘.</p>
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
        Carnet<span className="brand-dot">.</span> {version && <span className="muted">version {version}</span>}
      </h3>
      <p className="muted small">Notes locales, chiffrables et sans compte. Logiciel libre sous licence MIT.</p>
      <div className="row">
        <button className="btn" onClick={() => openUrl("https://github.com/Ben-Jii35/Carnet.-").catch(() => undefined)}>
          Code source sur GitHub
        </button>
      </div>
    </section>
    <VaultStats />
    </>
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
      ["Pages", n("document")],
      ["Dossiers", n("folder")],
      ["Bases de données", n("database")],
      ["Dessins et cartes", n("drawing") + n("mindmap")],
      ["Tâches terminées", `${done} / ${tasks.length}`],
      ["Favoris", alive.filter((p) => p.isFavorite).length],
      ["Première page", new Date(oldest).toLocaleDateString("fr-FR", { month: "short", year: "numeric" })],
    ] as [string, string | number][];
  }, [pages, tasks]);
  return (
    <section className="card">
      <h3>Ce coffre en chiffres</h3>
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
      <h3>Apparence</h3>
      <div className="appearance-grid">
        <span>Thème</span>
        <Seg<Theme>
          value={config.theme ?? "system"}
          onChange={setTheme}
          options={[
            ["system", "Système"],
            ["light", "Clair"],
            ["dark", "Sombre"],
          ]}
        />
        <span>Couleur d'accent</span>
        <div className="accent-row" role="radiogroup" aria-label="Couleur d'accent">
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
        <span>Taille du texte</span>
        <Seg<TextSize>
          value={a.textSize}
          onChange={(textSize) => setAppearance({ textSize })}
          options={[
            ["small", "Petite"],
            ["normal", "Normale"],
            ["large", "Grande"],
          ]}
        />
        <span>Largeur des pages</span>
        <Seg<PageWidth>
          value={a.pageWidth}
          onChange={(pageWidth) => setAppearance({ pageWidth })}
          options={[
            ["narrow", "Étroite"],
            ["normal", "Normale"],
            ["wide", "Large"],
          ]}
        />
        <span>Police des pages</span>
        <Seg<EditorFont>
          value={a.editorFont}
          onChange={(editorFont) => setAppearance({ editorFont })}
          options={[
            ["sans", "Sans serif"],
            ["serif", "Serif"],
            ["mono", "Machine à écrire"],
          ]}
        />
      </div>
    </section>
  );
}

function VaultSection() {
  const { vault, setVault, fail, toast } = useApp();
  const [name, setName] = useState(vault?.name ?? "");
  if (!vault) return null;
  return (
    <section className="card">
      <h3>Coffre</h3>
      <label className="field">
        <span>Nom</span>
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
                  toast("Coffre renommé");
                })
                .catch(fail)
            }
          >
            Renommer
          </button>
        </div>
      </label>
      <p className="muted small">
        Emplacement : <code>{vault.path}</code>
      </p>
      <div className="row">
        <button className="btn" onClick={() => revealItemInDir(`${vault.path}`).catch(fail)}>
          Ouvrir le dossier
        </button>
        <button className="btn ghost" onClick={() => api.vaultClose().then(() => setVault(null)).catch(fail)}>
          Fermer le coffre
        </button>
      </div>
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
      <h3>Exporter et importer</h3>
      <p className="muted small">
        Tes notes restent à toi : exporte tout le coffre en fichiers Markdown (arborescence et images comprises), ou importe un dossier
        depuis Notion (archive .zip), Obsidian ou un autre outil. Les pages verrouillées ne sont jamais exportées en clair.
      </p>
      <div className="row wrap">
        <button className="btn" disabled={busy} onClick={run(exportVault)}>
          <Icon name="download" size={14} /> Exporter tout en Markdown…
        </button>
        <button className="btn" disabled={busy} onClick={openImportDialog}>
          <Icon name="upload" size={14} /> Importer (Notion, Obsidian, Markdown)…
        </button>
      </div>
    </section>
  );
}

function BackupSection() {
  const { vault, setVault, fail, toast } = useApp();
  const [s, setS] = useState<BackupSettings | null>(vault?.settings.backup ?? null);
  const [list, setList] = useState<BackupEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);

  const load = useCallback(() => api.backupList().then(setList).catch(fail), [fail]);
  useEffect(() => void load(), [load]);

  if (!vault || !s) return null;
  const iv = splitInterval(s.intervalMinutes);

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
      toast(`Sauvegarde créée : ${b.fileName}`);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    const path = restoreTarget;
    setRestoreTarget(null);
    if (!path) return;
    setBusy(true);
    try {
      await flushAll();
      const v = await api.backupRestore(path);
      await setVault(v);
      toast("Sauvegarde restaurée. L'état précédent a été sauvegardé juste avant.");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const pickArchive = async () => {
    const f = await open({ title: "Restaurer une sauvegarde", filters: [{ name: "Sauvegarde Carnet", extensions: ["zip"] }] });
    if (typeof f === "string") setRestoreTarget(f);
  };

  const pickDir = async () => {
    const d = await open({ directory: true, title: "Dossier des sauvegardes" });
    if (typeof d === "string") save({ ...s, directory: d });
  };

  return (
    <section className="card">
      <h3>Sauvegardes</h3>
      <label className="check">
        <input type="checkbox" checked={s.enabled} onChange={(e) => save({ ...s, enabled: e.target.checked })} />
        Sauvegarde automatique
      </label>
      <fieldset disabled={!s.enabled} className="stack">
        <div className="row wrap">
          <span>Toutes les</span>
          <input
            type="number"
            min={0}
            className="narrow"
            value={iv.n}
            onChange={(e) => save({ ...s, intervalMinutes: Math.max(0, Number(e.target.value) || 0) * UNIT_MIN[iv.unit] })}
          />
          <select
            value={iv.unit}
            onChange={(e) => save({ ...s, intervalMinutes: iv.n * UNIT_MIN[e.target.value as Unit] })}
          >
            <option value="minutes">minutes</option>
            <option value="heures">heures</option>
            <option value="jours">jours</option>
          </select>
          <span className="muted small">(0 = désactivé)</span>
        </div>
        <label className="check">
          <input type="checkbox" checked={s.onClose} onChange={(e) => save({ ...s, onClose: e.target.checked })} />
          Sauvegarder aussi à la fermeture de l'application
        </label>
      </fieldset>
      <div className="row wrap">
        <span>Conserver les</span>
        <input
          type="number"
          min={1}
          className="narrow"
          value={s.keep}
          onChange={(e) => save({ ...s, keep: Math.max(1, Number(e.target.value) || 1) })}
        />
        <span>dernières sauvegardes</span>
      </div>
      <div className="row wrap">
        <span>Dossier :</span>
        <code className="grow">{s.directory || `${vault.path}/backups`}</code>
        <button className="btn small" onClick={pickDir}>
          Changer…
        </button>
        {s.directory && (
          <button className="btn small ghost" onClick={() => save({ ...s, directory: null })}>
            Par défaut
          </button>
        )}
      </div>
      <div className="row">
        <button className="btn primary" onClick={now} disabled={busy}>
          Sauvegarder maintenant
        </button>
        <button className="btn" onClick={pickArchive} disabled={busy}>
          Restaurer depuis un fichier…
        </button>
      </div>
      {list.length > 0 && (
        <ul className="list">
          {list.map((b) => (
            <li key={b.path} className="list-row">
              <span>
                {fmtDate(b.createdAt)} <span className="muted small">· {fmtSize(b.size)}</span>
              </span>
              <button className="btn small" disabled={busy} onClick={() => setRestoreTarget(b.path)}>
                Restaurer
              </button>
            </li>
          ))}
        </ul>
      )}
      {restoreTarget && (
        <Confirm
          title="Restaurer cette sauvegarde ?"
          message={
            <p>
              Le contenu actuel du coffre (pages et fichiers) sera remplacé par celui de la sauvegarde. Une sauvegarde
              de sécurité de l'état actuel est créée juste avant.
            </p>
          }
          confirmLabel="Restaurer"
          onConfirm={restore}
          onCancel={() => setRestoreTarget(null)}
        />
      )}
    </section>
  );
}

function SecuritySection() {
  const { vault, unlocked, relockAll, fail } = useApp();
  if (!vault) return null;
  const minutes = vault.settings.security?.autoLockMinutes ?? 10;
  const save = (autoLockMinutes: number) =>
    api
      .securitySettingsSet({ autoLockMinutes })
      .then((v) => useApp.setState({ vault: v }))
      .catch(fail);
  return (
    <section className="card">
      <h3>Pages verrouillées</h3>
      <div className="row wrap">
        <span>Reverrouiller après</span>
        <input
          type="number"
          min={0}
          className="narrow"
          value={minutes}
          onChange={(e) => save(Math.max(0, Math.round(Number(e.target.value) || 0)))}
        />
        <span>minutes d'inactivité</span>
        <span className="muted small">(0 = seulement à la fermeture)</span>
      </div>
      <div className="row wrap">
        <button className="btn" disabled={unlocked.size === 0} onClick={() => relockAll().catch(fail)}>
          Tout reverrouiller maintenant
        </button>
        <span className="muted small">
          {unlocked.size === 0 ? "Aucune page déverrouillée." : `${unlocked.size} page(s) déverrouillée(s) pour cette session.`}
        </span>
      </div>
      <p className="muted small">
        Le contenu d'une page verrouillée est chiffré sur le disque (Argon2id + XChaCha20-Poly1305). Sans son mot de passe, il est
        irrécupérable.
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
      <h3>Corbeille</h3>
      <div className="form-grid">
        <label htmlFor="trash-auto">Vider automatiquement</label>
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
              {d === 0 ? "Jamais" : `Après ${d} jours`}
            </option>
          ))}
        </select>
      </div>
      <p className="muted small">Vérifié à l'ouverture du coffre. Une page effacée de la corbeille ne peut plus être restaurée (sauf depuis une sauvegarde).</p>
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
      <h3>Nettoyage des fichiers</h3>
      <p className="muted small">
        Vérifie la cohérence entre la base et le dossier <code>files/</code> : fichiers orphelins, fichiers inconnus,
        fichiers manquants et références cassées.
      </p>
      <div className="row">
        <button className="btn" onClick={() => api.filesScan().then(setReport).catch(fail)}>
          Analyser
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
                  toast("Nettoyage terminé");
                })
                .catch(fail)
            }
          >
            Nettoyer
          </button>
        )}
      </div>
      {report && (
        <ul className="report">
          <li>Fichiers inutilisés : {report.orphanedFiles.length}</li>
          <li>
            Fichiers inconnus de la base : {report.untrackedFiles.length}
            {report.untrackedFiles.length > 0 && <span className="muted small"> (déplacés dans backups/ au nettoyage)</span>}
          </li>
          <li>Fichiers manquants sur le disque : {report.missingFiles.length}</li>
          <li>
            Références cassées : {report.brokenRefs.length}
            {report.brokenRefs.map((r) => (
              <div key={r.pageId + r.fileId} className="muted small">
                · {r.pageTitle || "Sans titre"} → {r.fileId.slice(0, 12)}…
              </div>
            ))}
          </li>
        </ul>
      )}
    </section>
  );
}
