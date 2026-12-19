// Préférences d'interface propres à cet ordinateur (barre latérale, accueil, démarrage).
// Gardées dans le localStorage : elles ne voyagent pas avec le coffre.
import { create } from "zustand";
import type { IconName } from "../components/common/Icon";

export type SidebarZone = "top" | "middle" | "bottom";
export type SidebarModuleId =
  | "search"
  | "new"
  | "home"
  | "tasks"
  | "calendar"
  | "favorites"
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

/** Ordre par défaut, zone par zone. « Paramètres » reste toujours visible en bas. */
export const SIDEBAR_MODULES: SidebarModuleDef[] = [
  { id: "search", label: "Rechercher", icon: "search", zone: "top", hint: "Palette de recherche (Ctrl K)" },
  { id: "new", label: "Nouvelle page", icon: "plus", zone: "top", hint: "Création rapide, modèles et import" },
  { id: "home", label: "Accueil", icon: "home", zone: "top", hint: "Tableau de bord du coffre" },
  { id: "tasks", label: "Tâches", icon: "tasks", zone: "top", hint: "Liste des tâches et compteur du jour" },
  { id: "calendar", label: "Calendrier", icon: "calendar", zone: "top", hint: "Agenda mois, semaine et jour" },
  { id: "favorites", label: "Favoris", icon: "star", zone: "middle", hint: "Pages marquées d'une étoile" },
  { id: "categories", label: "Catégories", icon: "tag", zone: "middle", hint: "Étiquettes de couleur" },
  { id: "pages", label: "Pages", icon: "page", zone: "middle", hint: "Arborescence complète du coffre" },
  { id: "trash", label: "Corbeille", icon: "trash", zone: "bottom", hint: "Pages supprimées" },
];

export const ZONE_LABELS: Record<SidebarZone, string> = {
  top: "En haut",
  middle: "Au milieu (défilant)",
  bottom: "En bas",
};

export interface SidebarLayout {
  order: SidebarModuleId[];
  hidden: SidebarModuleId[];
  /** Pastille « en retard / aujourd'hui » à côté de Tâches. */
  taskBadge: boolean;
  /** Nombre d'éléments à côté de chaque catégorie. */
  categoryCounts: boolean;
}

export type HomeBlockId = "capture" | "resume" | "quick" | "today" | "recent" | "favorites" | "scratch";
export const HOME_BLOCKS: { id: HomeBlockId; label: string }[] = [
  { id: "capture", label: "Barre de capture (tâche rapide, recherche, note du jour)" },
  { id: "resume", label: "Reprendre la dernière page" },
  { id: "quick", label: "Création rapide" },
  { id: "today", label: "Agenda des 7 prochains jours" },
  { id: "recent", label: "Pages récentes" },
  { id: "favorites", label: "Favoris" },
  { id: "scratch", label: "Bloc-notes" },
];

export type StartView = "home" | "last";

export interface Prefs {
  sidebar: SidebarLayout;
  homeHidden: HomeBlockId[];
  startView: StartView;
}

export const DEFAULT_PREFS: Prefs = {
  sidebar: {
    order: SIDEBAR_MODULES.map((m) => m.id),
    hidden: [],
    taskBadge: true,
    categoryCounts: true,
  },
  homeHidden: [],
  startView: "home",
};

const KEY = "carnet.prefs";
const isModule = (x: unknown): x is SidebarModuleId => SIDEBAR_MODULES.some((m) => m.id === x);

/** Remet d'aplomb des préférences lues sur le disque (anciennes versions, valeurs inconnues). */
export function normalizePrefs(raw: unknown): Prefs {
  type Loose = { sidebar?: { order?: unknown; hidden?: unknown; taskBadge?: boolean; categoryCounts?: boolean }; homeHidden?: unknown; startView?: unknown };
  const r = (raw && typeof raw === "object" ? raw : {}) as Loose;
  const sb = r.sidebar ?? {};
  const order: SidebarModuleId[] = Array.isArray(sb.order) ? sb.order.filter(isModule) : [];
  const uniq = [...new Set(order)];
  // Un module ajouté par une nouvelle version prend sa place par défaut à la fin de sa zone.
  for (const m of SIDEBAR_MODULES) if (!uniq.includes(m.id)) uniq.push(m.id);
  return {
    sidebar: {
      order: uniq,
      hidden: Array.isArray(sb.hidden) ? [...new Set(sb.hidden.filter(isModule))] : [],
      taskBadge: sb.taskBadge ?? true,
      categoryCounts: sb.categoryCounts ?? true,
    },
    homeHidden: Array.isArray(r.homeHidden) ? r.homeHidden.filter((b): b is HomeBlockId => HOME_BLOCKS.some((x) => x.id === b)) : [],
    startView: r.startView === "last" ? "last" : "home",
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
}

export const usePrefs = create<PrefsStore>((set, get) => {
  const save = (patch: Partial<Prefs>) => {
    set(patch);
    const { sidebar, homeHidden, startView } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ sidebar, homeHidden, startView }));
    } catch {
      /* stockage plein ou indisponible : la préférence reste pour la session */
    }
  };
  return {
    ...load(),
    setSidebar: (sidebar) => save({ sidebar }),
    resetSidebar: () => save({ sidebar: DEFAULT_PREFS.sidebar }),
    setHomeBlock: (id, visible) => {
      const rest = get().homeHidden.filter((x) => x !== id);
      save({ homeHidden: visible ? rest : [...rest, id] });
    },
    setStartView: (startView) => save({ startView }),
  };
});

/** Dernière page ouverte, par coffre, pour le démarrage « reprendre où j'en étais ». */
export const lastPageKey = (vaultId: string) => `carnet.lastPage.${vaultId}`;
