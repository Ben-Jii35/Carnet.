// Préférences d'interface propres à cet ordinateur (barre latérale, accueil, démarrage).
// Gardées dans le localStorage : elles ne voyagent pas avec le coffre.
import { normalizeShortcuts, type ShortcutOverrides } from "./shortcuts";
import { create } from "zustand";
import type { IconName } from "../components/common/Icon";
import { t } from "../i18n";

export type SidebarZone = "top" | "middle" | "bottom";
export type SidebarModuleId =
  | "search"
  | "new"
  | "home"
  | "journal"
  | "tasks"
  | "calendar"
  | "graph"
  | "favorites"
  | "recent"
  | "categories"
  | "pages"
  | "trash";

export interface SidebarModuleDef {
  id: SidebarModuleId;
  label: string;
  icon: IconName;
  zone: SidebarZone;
  hint: string;
}

/** Ordre par défaut, zone par zone. « Nouvelle page » ferme la zone du haut, « Paramètres » reste toujours visible en bas. */
export const SIDEBAR_MODULES: SidebarModuleDef[] = [
  { id: "search", label: t("Rechercher"), icon: "search", zone: "top", hint: t("Palette de recherche") },
  { id: "home", label: t("Accueil"), icon: "home", zone: "top", hint: t("Tableau de bord du coffre") },
  { id: "journal", label: t("Note du jour"), icon: "pen", zone: "top", hint: t("Ouvre la note d'aujourd'hui") },
  { id: "tasks", label: t("Tâches"), icon: "tasks", zone: "top", hint: t("Liste des tâches et compteur du jour") },
  { id: "calendar", label: t("Calendrier"), icon: "calendar", zone: "top", hint: t("Agenda mois, semaine et jour") },
  { id: "graph", label: t("Graphe"), icon: "graph", zone: "top", hint: t("Carte des liens entre les pages") },
  { id: "new", label: t("Nouvelle page"), icon: "plus", zone: "top", hint: t("Création rapide, modèles et import") },
  { id: "favorites", label: t("Favoris"), icon: "star", zone: "middle", hint: t("Pages marquées d'une étoile") },
  { id: "recent", label: t("Récents"), icon: "clock", zone: "middle", hint: t("Les 5 dernières pages modifiées") },
  { id: "categories", label: t("Catégories"), icon: "tag", zone: "middle", hint: t("Étiquettes de couleur") },
  { id: "pages", label: t("Pages"), icon: "page", zone: "middle", hint: t("Arborescence complète du coffre") },
  { id: "trash", label: t("Corbeille"), icon: "trash", zone: "bottom", hint: t("Pages supprimées") },
];

export const ZONE_LABELS: Record<SidebarZone, string> = {
  top: t("En haut"),
  middle: t("Au milieu (défilant)"),
  bottom: t("En bas"),
};

export interface SidebarLayout {
  order: SidebarModuleId[];
  hidden: SidebarModuleId[];
  /** Pastille « en retard / aujourd'hui » à côté de Tâches. */
  taskBadge: boolean;
  /** Nombre d'éléments à côté de chaque catégorie. */
  categoryCounts: boolean;
}

export type HomeBlockId = "capture" | "resume" | "quick" | "today" | "journal" | "recent" | "favorites" | "scratch";
export const HOME_BLOCKS: { id: HomeBlockId; label: string }[] = [
  { id: "capture", label: t("Capture rapide (tâche, événement, note)") },
  { id: "resume", label: t("Reprendre la dernière page") },
  { id: "quick", label: t("Création rapide") },
  { id: "today", label: t("Agenda de la semaine et mini-calendrier") },
  { id: "journal", label: t("Aperçu de la note du jour") },
  { id: "recent", label: t("Pages récentes") },
  { id: "favorites", label: t("Favoris") },
  { id: "scratch", label: t("Bloc-notes") },
];

export type StartView = "home" | "last" | "journal";

export const ACCENTS = [
  { id: "orange", label: t("Orange"), color: "#e86f3d" },
  { id: "blue", label: t("Bleu"), color: "#3b7dd8" },
  { id: "green", label: t("Vert"), color: "#3f8f5f" },
  { id: "violet", label: t("Violet"), color: "#8b5cd6" },
  { id: "pink", label: t("Rose"), color: "#d6457f" },
  { id: "teal", label: t("Turquoise"), color: "#1f9a9a" },
  { id: "graphite", label: t("Graphite"), color: "#5b5f66" },
] as const;
export type AccentId = (typeof ACCENTS)[number]["id"];
export type TextSize = "small" | "normal" | "large";
export type PageWidth = "narrow" | "normal" | "wide";
export type EditorFont = "sans" | "serif" | "mono";

export interface Appearance {
  accent: AccentId;
  textSize: TextSize;
  pageWidth: PageWidth;
  editorFont: EditorFont;
  /** Ligne entre le titre d'une page et son texte. */
  titleRule: boolean;
}

export const TEXT_SIZES: Record<TextSize, string> = { small: "14px", normal: "15px", large: "17px" };
export const PAGE_WIDTHS: Record<PageWidth, string> = { narrow: "640px", normal: "760px", wide: "1000px" };
export const EDITOR_FONTS: Record<EditorFont, string> = {
  sans: "var(--font)",
  serif: '"Iowan Old Style", "Charter", "Georgia", "Noto Serif", serif',
  mono: "var(--mono)",
};

/** Notifications du système : tâche à son heure, événement quelques minutes avant. */
export interface Reminders {
  tasks: boolean;
  /** Minutes avant un événement (0 = pas de rappel). */
  eventsBefore: number;
  /** Heure « HH:MM » du rappel d'écrire la note du jour ("" = jamais). */
  journalAt: string;
  /** Heure où annoncer les tâches du jour sans heure ; vide : jamais. */
  dayTasksAt: string;
}
export const EVENT_REMINDER_CHOICES = [0, 5, 10, 15, 30, 60];
/** Heure de la liste des tâches du jour sans heure ; vide : pas de rappel. */
export const DAY_REMINDER_CHOICES = ["", "06:00", "07:00", "08:00", "09:00", "10:00", "12:00"];
export const JOURNAL_REMINDER_CHOICES = ["", "08:00", "12:00", "18:00", "20:00", "21:00", "22:00"];

/** Dictionnaires livrés avec Carnet (`src-tauri/dictionaries`). */
export const SPELL_LANGS = [
  { id: "fr", label: "Français" },
  { id: "en-US", label: "English (US)" },
  { id: "en-GB", label: "English (UK)" },
  { id: "es", label: "Español" },
] as const;
export type SpellLang = (typeof SPELL_LANGS)[number]["id"];

export interface Prefs {
  sidebar: SidebarLayout;
  homeHidden: HomeBlockId[];
  startView: StartView;
  appearance: Appearance;
  reminders: Reminders;
  /** Typographie française à la frappe (guillemets, espaces insécables…). */
  typography: boolean;
  /** Raccourci système (Ctrl Alt N par défaut) qui fait apparaître Carnet pour noter, même depuis une autre application. */
  globalShortcut: boolean;
  /** Ce qu'il ouvre : la petite fenêtre de capture, ou Carnet et sa palette. */
  globalOpens: "capture" | "app";
  /** Soulignement des fautes d'orthographe. */
  spellcheck: boolean;
  /** Dictionnaires de Carnet utilisés dans les pages (deux au plus). Vide : correcteur du système. */
  spellLangs: SpellLang[];
  /** Mode focus : la ligne en cours reste au milieu de l'écran (défilement « machine à écrire »). */
  typewriter: boolean;
  /** Réception des pages envoyées par l'extension de navigateur (serveur local, 127.0.0.1). */
  clipper: boolean;
  /** Fermer la fenêtre laisse Carnet actif en arrière-plan, avec une icône près de l'horloge. */
  keepRunning: boolean;
  /** L'assistant IA reçoit aussi les tâches et l'agenda. */
  aiAgenda: boolean;
  /** Garder les conversations avec l'assistant dans le coffre. */
  aiMemory: boolean;
  /** Regarder sur GitHub si une nouvelle version existe. */
  checkUpdates: boolean;
  /** Raccourcis clavier modifiés (Paramètres → Raccourcis clavier). */
  shortcuts: ShortcutOverrides;
}

export const DEFAULT_PREFS: Prefs = {
  sidebar: {
    order: SIDEBAR_MODULES.map((m) => m.id),
    hidden: ["recent"],
    taskBadge: true,
    categoryCounts: true,
  },
  homeHidden: [],
  startView: "home",
  appearance: { accent: "orange", textSize: "normal", pageWidth: "normal", editorFont: "sans", titleRule: true },
  reminders: { tasks: true, eventsBefore: 10, dayTasksAt: "09:00", journalAt: "" },
  typography: true,
  globalShortcut: false,
  globalOpens: "capture",
  spellcheck: true,
  spellLangs: [],
  typewriter: false,
  clipper: false,
  keepRunning: true,
  aiAgenda: false,
  aiMemory: true,
  checkUpdates: true,
  shortcuts: {},
};

/** Applique l'apparence au document : couleur d'accent, taille du texte, largeur et police des pages. */
export function applyAppearance(a: Appearance) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.accent = a.accent;
  root.style.setProperty("--editor-size", TEXT_SIZES[a.textSize]);
  root.style.setProperty("--page-width", PAGE_WIDTHS[a.pageWidth]);
  root.style.setProperty("--editor-font", EDITOR_FONTS[a.editorFont]);
}

/** Modules masqués tant que l'utilisateur ne les active pas (y compris après une mise à jour). */
const HIDDEN_BY_DEFAULT: SidebarModuleId[] = ["recent"];

const KEY = "carnet.prefs";
/** 2 : « Nouvelle page » passe en bas de sa zone. L'ordre était enregistré même sans y avoir touché. */
const LAYOUT = 2;
const ORDER_V1 = "search,new,home,journal,tasks,calendar,graph,favorites,recent,categories,pages,trash";
const pick = <T extends string>(v: unknown, allowed: readonly T[], def: T): T => (allowed.includes(v as T) ? (v as T) : def);
const isSpellLang = (x: unknown): x is SpellLang => SPELL_LANGS.some((l) => l.id === x);
const isModule = (x: unknown): x is SidebarModuleId => SIDEBAR_MODULES.some((m) => m.id === x);

/** Remet d'aplomb des préférences lues sur le disque (anciennes versions, valeurs inconnues). */
export function normalizePrefs(raw: unknown): Prefs {
  type Loose = {
    layout?: unknown;
    sidebar?: { order?: unknown; hidden?: unknown; taskBadge?: boolean; categoryCounts?: boolean };
    homeHidden?: unknown;
    startView?: unknown;
    appearance?: Partial<Record<keyof Appearance, unknown>>;
    reminders?: { tasks?: unknown; eventsBefore?: unknown; dayTasksAt?: unknown; journalAt?: unknown };
    typography?: unknown;
    globalShortcut?: unknown;
    globalOpens?: unknown;
    spellcheck?: unknown;
    spellLangs?: unknown;
    typewriter?: unknown;
    clipper?: unknown;
    keepRunning?: unknown;
    aiAgenda?: unknown;
    aiMemory?: unknown;
    checkUpdates?: unknown;
    shortcuts?: unknown;
  };
  const r = (raw && typeof raw === "object" ? raw : {}) as Loose;
  const sb = r.sidebar ?? {};
  const ap = r.appearance ?? {};
  const saved: SidebarModuleId[] = Array.isArray(sb.order) ? sb.order.filter(isModule) : [];
  const order = r.layout !== LAYOUT && saved.join() === ORDER_V1 ? SIDEBAR_MODULES.map((m) => m.id) : saved;
  const uniq = [...new Set(order)];
  // Un module ajouté par une nouvelle version prend sa place par défaut à la fin de sa zone.
  const added: SidebarModuleId[] = [];
  for (const m of SIDEBAR_MODULES)
    if (!uniq.includes(m.id)) {
      uniq.push(m.id);
      added.push(m.id);
    }
  const hidden = Array.isArray(sb.hidden) ? [...new Set(sb.hidden.filter(isModule))] : [];
  for (const m of added) if (HIDDEN_BY_DEFAULT.includes(m) && !hidden.includes(m)) hidden.push(m);
  return {
    sidebar: {
      order: uniq,
      hidden,
      taskBadge: sb.taskBadge ?? true,
      categoryCounts: sb.categoryCounts ?? true,
    },
    homeHidden: Array.isArray(r.homeHidden) ? r.homeHidden.filter((b): b is HomeBlockId => HOME_BLOCKS.some((x) => x.id === b)) : [],
    startView: r.startView === "last" || r.startView === "journal" ? r.startView : "home",
    appearance: {
      accent: pick(ap.accent, ACCENTS.map((x) => x.id), "orange"),
      textSize: pick(ap.textSize, Object.keys(TEXT_SIZES) as TextSize[], "normal"),
      pageWidth: pick(ap.pageWidth, Object.keys(PAGE_WIDTHS) as PageWidth[], "normal"),
      editorFont: pick(ap.editorFont, Object.keys(EDITOR_FONTS) as EditorFont[], "sans"),
      titleRule: ap.titleRule !== false,
    },
    reminders: {
      tasks: r.reminders?.tasks !== false,
      eventsBefore: EVENT_REMINDER_CHOICES.includes(r.reminders?.eventsBefore as number) ? (r.reminders!.eventsBefore as number) : 10,
      dayTasksAt: DAY_REMINDER_CHOICES.includes(r.reminders?.dayTasksAt as string) ? (r.reminders!.dayTasksAt as string) : "09:00",
      journalAt: JOURNAL_REMINDER_CHOICES.includes(r.reminders?.journalAt as string) ? (r.reminders!.journalAt as string) : "",
    },
    typography: r.typography !== false,
    globalShortcut: r.globalShortcut === true,
    // Celui qui se servait déjà du raccourci garde ce qu'il ouvrait.
    globalOpens: r.globalOpens === "app" || r.globalOpens === "capture" ? r.globalOpens : r.globalShortcut === true ? "app" : "capture",
    spellcheck: r.spellcheck !== false,
    spellLangs: Array.isArray(r.spellLangs) ? [...new Set(r.spellLangs.filter(isSpellLang))].slice(0, 2) : [],
    typewriter: r.typewriter === true,
    clipper: r.clipper === true,
    keepRunning: r.keepRunning !== false,
    aiAgenda: r.aiAgenda === true,
    aiMemory: r.aiMemory !== false,
    checkUpdates: r.checkUpdates !== false,
    shortcuts: normalizeShortcuts(r.shortcuts),
  };
}

export const moduleDef = (id: SidebarModuleId) => SIDEBAR_MODULES.find((m) => m.id === id)!;

/** Modules d'une zone, dans l'ordre choisi. */
export function zoneModules(layout: SidebarLayout, zone: SidebarZone): SidebarModuleId[] {
  return layout.order.filter((id) => moduleDef(id).zone === zone);
}

/** Déplace un module d'un cran dans sa zone (-1 vers le haut, +1 vers le bas). */
export function moveModule(layout: SidebarLayout, id: SidebarModuleId, dir: -1 | 1): SidebarLayout {
  const zone = moduleDef(id).zone;
  const inZone = zoneModules(layout, zone);
  const i = inZone.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= inZone.length) return layout;
  const a = layout.order.indexOf(inZone[i]);
  const b = layout.order.indexOf(inZone[j]);
  const order = [...layout.order];
  [order[a], order[b]] = [order[b], order[a]];
  return { ...layout, order };
}

export function toggleModule(layout: SidebarLayout, id: SidebarModuleId, visible: boolean): SidebarLayout {
  const hidden = layout.hidden.filter((x) => x !== id);
  return { ...layout, hidden: visible ? hidden : [...hidden, id] };
}

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    return normalizePrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizePrefs(null);
  }
}

interface PrefsStore extends Prefs {
  setSidebar: (s: SidebarLayout) => void;
  resetSidebar: () => void;
  setHomeBlock: (id: HomeBlockId, visible: boolean) => void;
  setStartView: (v: StartView) => void;
  setAppearance: (patch: Partial<Appearance>) => void;
  setReminders: (patch: Partial<Reminders>) => void;
  setTypography: (on: boolean) => void;
  setGlobalShortcut: (on: boolean) => void;
  setGlobalOpens: (what: Prefs["globalOpens"]) => void;
  setSpellcheck: (on: boolean) => void;
  setSpellLangs: (langs: SpellLang[]) => void;
  setTypewriter: (on: boolean) => void;
  setClipper: (on: boolean) => void;
  setKeepRunning: (on: boolean) => void;
  setAiAgenda: (on: boolean) => void;
  setAiMemory: (on: boolean) => void;
  setCheckUpdates: (on: boolean) => void;
  setShortcuts: (s: ShortcutOverrides) => void;
}

export const usePrefs = create<PrefsStore>((set, get) => {
  const save = (patch: Partial<Prefs>) => {
    set(patch);
    const { sidebar, homeHidden, startView, appearance, reminders, typography, globalShortcut, globalOpens, spellcheck, spellLangs, typewriter, clipper, keepRunning, aiAgenda, aiMemory, checkUpdates, shortcuts } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ layout: LAYOUT, sidebar, homeHidden, startView, appearance, reminders, typography, globalShortcut, globalOpens, spellcheck, spellLangs, typewriter, clipper, keepRunning, aiAgenda, aiMemory, checkUpdates, shortcuts }));
    } catch {
      /* stockage plein ou indisponible : la préférence reste pour la session */
    }
  };
  const initial = load();
  applyAppearance(initial.appearance);
  return {
    ...initial,
    setSidebar: (sidebar) => save({ sidebar }),
    resetSidebar: () => save({ sidebar: DEFAULT_PREFS.sidebar }),
    setHomeBlock: (id, visible) => {
      const rest = get().homeHidden.filter((x) => x !== id);
      save({ homeHidden: visible ? rest : [...rest, id] });
    },
    setStartView: (startView) => save({ startView }),
    setAppearance: (patch) => {
      const appearance = { ...get().appearance, ...patch };
      applyAppearance(appearance);
      save({ appearance });
    },
    setReminders: (patch) => save({ reminders: { ...get().reminders, ...patch } }),
    setTypography: (typography) => save({ typography }),
    setGlobalShortcut: (globalShortcut) => save({ globalShortcut }),
    setGlobalOpens: (globalOpens) => save({ globalOpens }),
    setSpellcheck: (spellcheck) => save({ spellcheck }),
    setSpellLangs: (spellLangs) => save({ spellLangs }),
    setTypewriter: (typewriter) => save({ typewriter }),
    setClipper: (clipper) => save({ clipper }),
    setKeepRunning: (keepRunning) => save({ keepRunning }),
    setAiAgenda: (aiAgenda) => save({ aiAgenda }),
    setAiMemory: (aiMemory) => save({ aiMemory }),
    setCheckUpdates: (checkUpdates) => save({ checkUpdates }),
    setShortcuts: (shortcuts) => save({ shortcuts }),
  };
});

/** Dernière page ouverte, par coffre, pour le démarrage « reprendre où j'en étais ». */
export const lastPageKey = (vaultId: string) => `carnet.lastPage.${vaultId}`;
