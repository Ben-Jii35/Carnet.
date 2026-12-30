import { create } from "zustand";
import { neighbour, newTab, readTabs, saveTabs, type Pane, type Side, type Tab } from "./tabs";
import { showCarnet, syncWindowTheme } from "./windowChrome";
import { api, errorMessage } from "../api";
import { flushAll, unsavedTitles } from "../components/editor/autosave";
import type { AppConfig, BackupFailure, PageKind, PageMeta, Theme, VaultInfo } from "../api/types";
import { lastPageKey, usePrefs } from "./prefs";
import { t as tl } from "../i18n";

export type SettingsTab =
  | "general"
  | "sidebar"
  | "home"
  | "reminders"
  | "vault"
  | "organisation"
  | "security"
  | "ai"
  | "clipper"
  | "shortcuts"
  | "about";

const sameView = (a: View, b: View) => JSON.stringify(a) === JSON.stringify(b);

/** Une vue de page n'a de sens que si la page existe encore hors corbeille. */
const alive = (pages: PageMeta[], v: View) => v.kind !== "page" || pages.some((p) => p.id === v.id && p.trashedAt === null);

/** Nouvelle vue : l'actuelle part dans « Précédent », « Suivant » est vidé. */
function pushHistory(s: { view: View; back: View[] }, view: View): { view: View; back?: View[]; forward?: View[] } {
  if (sameView(s.view, view)) return { view };
  return { view, back: [...s.back, s.view].slice(-50), forward: [] };
}

export type View =
  | { kind: "page"; id: string }
  | { kind: "trash" }
  | { kind: "settings"; tab?: SettingsTab }
  | { kind: "home" }
  | { kind: "tasks"; id?: string }
  | { kind: "calendar"; event?: { id: string; start: string } }
  | { kind: "graph"; focus?: string }
  | { kind: "category"; id: string };

interface Toast {
  id: number;
  text: string;
  tone: "info" | "error";
  action?: { label: string; run: () => void };
}

interface AppStore {
  ready: boolean;
  config: AppConfig;
  vault: VaultInfo | null;
  pages: PageMeta[];
  view: View;
  searchOpen: boolean;
  toasts: Toast[];
  /** Barre latérale épinglée (visible) ou repliée (apparaît au survol du bord gauche). */
  /** Barre latérale affichée à côté du contenu : voulue, et la fenêtre est assez large. */
  sidebarPinned: boolean;
  sidebarWanted: boolean;
  narrow: boolean;
  setNarrow: (narrow: boolean) => void;
  setSidebarWanted: (wanted: boolean) => void;
  sidebarPeek: boolean;
  /** Mode focus : barre latérale et barre du haut masquées, écriture seule. */
  focusMode: boolean;
  /** Onglets ; celui qui est montré (`tab`) a sa vue à jour dans `view`, pas ici. */
  tabs: Tab[];
  tab: number;
  openTab: (view: View, background?: boolean) => void;
  selectTab: (id: number) => void;
  closeTab: (id: number) => void;
  setTabs: (tabs: Tab[]) => void;
  /** Page ouverte à droite, et volet où se trouve le clavier. */
  side: Side | null;
  pane: Pane;
  openSide: (id: string) => void;
  closeSide: () => void;
  focusPane: (pane: Pane) => void;
  setFocusMode: (on: boolean) => void;
  /** Pages verrouillées actuellement déverrouillées (clé en mémoire côté Rust). */
  unlocked: Set<string>;
  setUnlocked: (id: string, open: boolean) => void;
  relockAll: () => Promise<void>;
  setBackupFailure: (f: BackupFailure | null) => void;
  toggleSidebar: () => void;
  setSidebarPeek: (peek: boolean) => void;

  /** Écran de choix du coffre : accueil ou directement « Créer ». */
  vaultPicker: "welcome" | "create";
  /** Ferme le coffre courant et montre l'écran de choix. */
  changeVault: (step?: "welcome" | "create") => Promise<void>;

  init: () => Promise<void>;
  setVault: (v: VaultInfo | null) => Promise<void>;
  refreshPages: () => Promise<void>;
  upsertPage: (p: PageMeta) => void;
  openPage: (id: string) => void;
  setView: (v: View) => void;
  /** Historique de navigation (Alt ← / Alt →). */
  back: View[];
  forward: View[];
  goBack: () => void;
  goForward: () => void;
  createPage: (parentId: string | null, kind?: PageKind, title?: string) => Promise<PageMeta | undefined>;
  trashPage: (id: string) => Promise<void>;
  trashPages: (ids: string[]) => Promise<void>;
  setTheme: (t: Theme) => void;
  setSearchOpen: (open: boolean) => void;
  toast: (text: string, tone?: Toast["tone"], action?: Toast["action"]) => void;
  dismissToast: (id: number) => void;
  fail: (e: unknown) => void;
}

/** Onglets, celui qui est montré compris, tels qu'ils sont maintenant. */
export const liveTabs = (s: Pick<AppStore, "tabs" | "tab" | "view">): Tab[] => s.tabs.map((x) => (x.id === s.tab ? { ...x, view: s.view } : x));

/** La page de droite est-elle à l'écran ? Elle s'efface dans une fenêtre étroite et en mode focus. */
export const sideShown = (s: Pick<AppStore, "side" | "narrow" | "focusMode">) => !!s.side && !s.narrow && !s.focusMode;

/** Page où se trouve le clavier, ou `null` si c'est un autre écran. */
export const currentPage = (s: Pick<AppStore, "side" | "narrow" | "focusMode" | "pane" | "view"> = useApp.getState()): string | null =>
  sideShown(s) && s.pane === "side" ? s.side!.id : s.view.kind === "page" ? s.view.id : null;

/** La page est-elle à l'écran, à gauche ou à droite ? */
export const onScreen = (id: string, s: Pick<AppStore, "side" | "narrow" | "focusMode" | "view"> = useApp.getState()): boolean =>
  (s.view.kind === "page" && s.view.id === id) || (sideShown(s) && s.side!.id === id);

/** Le clavier est-il dans le volet qui contient `el` ? Sans page à côté, il n'y a qu'un volet. */
export const inActivePane = (el: Element | null): boolean => {
  const s = useApp.getState();
  return !sideShown(s) || el?.closest<HTMLElement>("[data-pane]")?.dataset.pane === s.pane;
};

let pendingScroll: { id: string; top: number } | null = null;
/** Hauteur où reprendre une page dont l'onglet vient d'être rouvert. */
export function takeScroll(id: string): number {
  const top = pendingScroll?.id === id ? pendingScroll.top : 0;
  pendingScroll = null;
  return top;
}

const first = newTab({ kind: "home" });
let toastId = 0;
let initStarted = false;

export const useApp = create<AppStore>((set, get) => ({
  ready: false,
  config: { vaults: [], lastVault: null, theme: "system" },
  vault: null,
  pages: [],
  view: { kind: "home" },
  searchOpen: false,
  toasts: [],
  sidebarPinned: localStorage.getItem("carnet.sidebarPinned") !== "0",
  sidebarWanted: localStorage.getItem("carnet.sidebarPinned") !== "0",
  narrow: false,
  setNarrow: (narrow) => set((s) => ({ narrow, ...(narrow && { pane: "main" as const }), sidebarPinned: s.sidebarWanted && !narrow, sidebarPeek: false })),
  setSidebarWanted: (sidebarWanted) =>
    set((s) => {
      localStorage.setItem("carnet.sidebarPinned", sidebarWanted ? "1" : "0");
      return { sidebarWanted, sidebarPinned: sidebarWanted && !s.narrow, sidebarPeek: false };
    }),
  sidebarPeek: false,
  focusMode: false,
  setFocusMode: (focusMode) => set((s) => ({ focusMode, sidebarPeek: false, pane: focusMode ? "main" : s.pane })),

  tabs: [first],
  tab: first.id,
  openTab: (view, background = false) => {
    const s = get();
    const known = liveTabs(s).find((x) => sameView(x.view, view));
    if (known) return background ? undefined : s.selectTab(known.id);
    const tab = newTab(view);
    const at = s.tabs.findIndex((x) => x.id === s.tab) + 1;
    set({ tabs: [...s.tabs.slice(0, at), tab, ...s.tabs.slice(at)], searchOpen: false });
    if (!background) get().selectTab(tab.id);
  },
  selectTab: (id) => {
    const s = get();
    const to = s.tabs.find((x) => x.id === id);
    if (!to || id === s.tab) return set({ pane: "main" });
    const view: View = alive(s.pages, to.view) ? to.view : { kind: "home" };
    const scroll = document.querySelector('[data-pane="main"] .main')?.scrollTop ?? 0;
    if (view.kind === "page") {
      pendingScroll = { id: view.id, top: to.scroll };
      if (s.vault) localStorage.setItem(lastPageKey(s.vault.id), view.id);
    }
    set({
      tabs: s.tabs.map((x) => (x.id === s.tab ? { ...x, view: s.view, back: s.back, forward: s.forward, scroll } : x)),
      tab: id,
      view,
      back: to.back,
      forward: to.forward,
      pane: "main",
      side: view.kind === "page" && s.side?.id === view.id ? null : s.side,
    });
  },
  closeTab: (id) => {
    const s = get();
    if (s.tabs.length < 2) return;
    if (id === s.tab) s.selectTab(neighbour(s.tabs, id)!.id);
    set({ tabs: get().tabs.filter((x) => x.id !== id) });
  },
  setTabs: (tabs) => set({ tabs }),

  side: null,
  pane: "main",
  openSide: (id) => {
    const s = get();
    // Déjà à gauche : une page ne s'ouvre jamais deux fois, ses deux copies s'écraseraient.
    if (s.view.kind === "page" && s.view.id === id) return;
    if (s.narrow) return s.openTab({ kind: "page", id });
    set({ side: { id, back: [] }, pane: "side", searchOpen: false });
  },
  closeSide: () => set({ side: null, pane: "main" }),
  focusPane: (pane) => get().pane !== pane && set({ pane }),
  unlocked: new Set(),
  setUnlocked: (id, open) =>
    set((s) => {
      const n = new Set(s.unlocked);
      if (open) n.add(id);
      else n.delete(id);
      return { unlocked: n };
    }),
  setBackupFailure: (backupFailure) => set((s) => ({ config: { ...s.config, backupFailure } })),
  relockAll: async () => {
    try {
      await flushAll();
      await api.lockLock(null);
    } finally {
      set({ unlocked: new Set() });
    }
  },

  // Fenêtre étroite : la barre passe par-dessus le contenu, sans toucher au choix de l'utilisateur.
  toggleSidebar: () => {
    const { narrow, sidebarPeek, sidebarWanted, setSidebarWanted } = get();
    if (narrow) set({ sidebarPeek: !sidebarPeek });
    else setSidebarWanted(!sidebarWanted);
  },
  setSidebarPeek: (sidebarPeek) => set({ sidebarPeek }),

  vaultPicker: "welcome",
  changeVault: async (step = "welcome") => {
    try {
      await flushAll();
      await api.vaultClose();
      const b = await api.bootstrap();
      set({ config: b.config, vaultPicker: step });
      await get().setVault(null);
    } catch (e) {
      get().fail(e);
    }
  },

  init: async () => {
    if (initStarted) return;
    initStarted = true;
    try {
      const b = await api.bootstrap();
      set({ config: b.config });
      applyTheme(b.config.theme ?? "system");
      if (b.error) get().toast(b.error, "error");
      await get().setVault(b.vault);
      listenAutoLock();
      listenBackups();
    } catch (e) {
      get().fail(e);
    } finally {
      set({ ready: true });
      // Lancé avec la session, Carnet n'a pas de fenêtre. Sans coffre à ouvrir ni icône près de l'horloge, il la faut.
      if ("__TAURI_INTERNALS__" in window && (!get().vault || !usePrefs.getState().keepRunning)) {
        void showCarnet();
      }
    }
  },

  setVault: async (vault) => {
    const only = newTab({ kind: "home" });
    set({ vault, pages: [], view: { kind: "home" }, back: [], forward: [], tabs: [only], tab: only.id, side: null, pane: "main", unlocked: new Set(), ...(vault ? { vaultPicker: "welcome" as const } : {}) });
    if (!vault) return;
    await get().refreshPages();
    // Démarrage : l'accueil, la dernière page ouverte ou la note du jour, selon les réglages.
    if (usePrefs.getState().startView === "last") {
      const last = localStorage.getItem(lastPageKey(vault.id));
      const page = last ? get().pages.find((p) => p.id === last && p.trashedAt === null) : undefined;
      const saved = readTabs(vault.id, get().pages);
      if (saved) set({ tabs: saved.tabs, tab: saved.active, view: saved.tabs.find((x) => x.id === saved.active)!.view });
      else if (page) set({ view: { kind: "page", id: page.id } });
    } else if (usePrefs.getState().startView === "journal") {
      void import("./journal").then((m) => m.openJournal());
    }
    // Met à jour la liste des coffres connus.
    try {
      const b = await api.bootstrap();
      set({ config: b.config });
    } catch {
      /* sans importance */
    }
  },

  refreshPages: async () => {
    try {
      // Un titre qu'on vient de taper n'est pas encore dans le coffre : la liste relue porterait l'ancien.
      const typing = unsavedTitles();
      const list = await api.pagesList();
      unsavedTitles().forEach((id) => typing.add(id));
      const titles = new Map(get().pages.filter((p) => typing.has(p.id)).map((p) => [p.id, p.title]));
      set({ pages: list.map((p) => ({ ...p, title: titles.get(p.id) ?? p.title })) });
    } catch (e) {
      get().fail(e);
    }
  },

  upsertPage: (p) =>
    set((s) => ({
      pages: s.pages.some((x) => x.id === p.id) ? s.pages.map((x) => (x.id === p.id ? p : x)) : [...s.pages, p],
    })),

  openPage: (id) => {
    const s = get();
    const side = sideShown(s) ? s.side : null;
    if (side?.id === id) return set({ pane: "side", searchOpen: false });
    if (side && s.pane === "side") {
      if (s.view.kind === "page" && s.view.id === id) return set({ pane: "main", searchOpen: false });
      return set({ side: { id, back: [...side.back, side.id].slice(-50) }, searchOpen: false });
    }
    if (s.vault) localStorage.setItem(lastPageKey(s.vault.id), id);
    set({ ...pushHistory(s, { kind: "page", id }), searchOpen: false, ...(s.side?.id === id && { side: null }) });
  },
  setView: (view) => (view.kind === "page" ? get().openPage(view.id) : set({ ...pushHistory(get(), view), pane: "main" })),
  back: [],
  forward: [],
  goBack: () => {
    const { forward, view, side, pane } = get();
    if (side && pane === "side") {
      const left = side.back.filter((id) => alive(get().pages, { kind: "page", id }) && !(view.kind === "page" && view.id === id));
      if (left.length) set({ side: { id: left[left.length - 1], back: left.slice(0, -1) } });
      return;
    }
    const back = get().back.filter((v) => alive(get().pages, v));
    const prev = back[back.length - 1];
    if (!prev) return set({ back });
    set({ view: prev, back: back.slice(0, -1), forward: [...forward, view] });
  },
  goForward: () => {
    const { back, view } = get();
    const forward = get().forward.filter((v) => alive(get().pages, v));
    const next = forward[forward.length - 1];
    if (!next) return set({ forward });
    set({ view: next, forward: forward.slice(0, -1), back: [...back, view] });
  },

  createPage: async (parentId, kind = "document", title) => {
    try {
      const p = await api.pageCreate(parentId, title ?? (kind === "folder" ? tl("Nouveau dossier") : kind === "code" ? tl("Nouveau dossier de code") : ""), kind);
      get().upsertPage(p);
      get().openPage(p.id);
      return p;
    } catch (e) {
      get().fail(e);
    }
  },

  trashPage: (id) => get().trashPages([id]),
  trashPages: async (ids) => {
    try {
      for (const id of ids) await api.pageTrash(id);
      await get().refreshPages();
      const v = get().view;
      let left = false;
      const beside = get().side;
      if (beside && !alive(get().pages, { kind: "page", id: beside.id })) get().closeSide();
      if (v.kind === "page") {
        const cur = get().pages.find((p) => p.id === v.id);
        if (!cur || cur.trashedAt !== null) {
          // Retour à la page qui la contenait (la base d'une fiche), sinon à l'accueil.
          const parent = get().pages.find((p) => p.id === cur?.parentId && p.trashedAt === null);
          set({ view: parent ? { kind: "page", id: parent.id } : { kind: "home" } });
          left = true;
        }
      }
      get().toast(ids.length > 1 ? tl("{0} pages déplacées dans la corbeille", ids.length) : tl("Page déplacée dans la corbeille"), "info", {
        label: tl("Annuler"),
        run: () => {
          Promise.all(ids.map(api.pageRestore))
            .then(() => get().refreshPages())
            .then(() => {
              if (left) set({ view: v });
            })
            .catch(get().fail);
        },
      });
    } catch (e) {
      get().fail(e);
    }
  },

  setTheme: (theme) => {
    applyTheme(theme);
    set((s) => ({ config: { ...s.config, theme } }));
    api.setTheme(theme).catch(get().fail);
  },

  setSearchOpen: (searchOpen) => set({ searchOpen }),

  toast: (text, tone = "info", action) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts, { id, text, tone, action }] }));
    setTimeout(() => get().dismissToast(id), tone === "error" || action ? 7000 : 3500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  fail: (e) => {
    console.error(e);
    get().toast(errorMessage(e), "error");
  },
}));

useApp.subscribe((s, prev) => {
  if (s.vault && s.vault === prev.vault && (s.tabs !== prev.tabs || s.tab !== prev.tab || (s.view !== prev.view && s.tabs.length > 1))) saveTabs(s.vault.id, liveTabs(s), s.tab);
});

const media = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
let currentTheme: Theme = "system";

export function applyTheme(theme: Theme) {
  currentTheme = theme;
  const dark = theme === "dark" || (theme === "system" && !!media?.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  syncWindowTheme(theme, dark);
}

media?.addEventListener("change", () => applyTheme(currentTheme));

/** Le cœur Rust signale une sauvegarde automatique manquée, puis le retour à la normale (`null`). */
function listenBackups() {
  if (!("__TAURI_INTERNALS__" in window)) return;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<BackupFailure | null>("backup-status", (e) => useApp.getState().setBackupFailure(e.payload)),
  );
}

/** Le cœur Rust reverrouille les pages inactives et prévient l'interface. */
function listenAutoLock() {
  if (!("__TAURI_INTERNALS__" in window)) return;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<string[]>("pages-locked", (e) => {
      const st = useApp.getState();
      const ids = e.payload.filter((id) => st.unlocked.has(id));
      if (!ids.length) return;
      const n = new Set(st.unlocked);
      ids.forEach((id) => n.delete(id));
      useApp.setState({ unlocked: n });
      st.toast(ids.length > 1 ? tl("{0} pages reverrouillées après inactivité", ids.length) : tl("Page reverrouillée après inactivité"));
    }),
  );
}
