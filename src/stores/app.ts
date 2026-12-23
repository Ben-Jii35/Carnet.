import { create } from "zustand";
import { syncWindowTheme } from "./windowChrome";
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
  setNarrow: (narrow) => set((s) => ({ narrow, sidebarPinned: s.sidebarWanted && !narrow, sidebarPeek: false })),
  setSidebarWanted: (sidebarWanted) =>
    set((s) => {
      localStorage.setItem("carnet.sidebarPinned", sidebarWanted ? "1" : "0");
      return { sidebarWanted, sidebarPinned: sidebarWanted && !s.narrow, sidebarPeek: false };
    }),
  sidebarPeek: false,
  focusMode: false,
  setFocusMode: (focusMode) => set({ focusMode, sidebarPeek: false }),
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
    }
  },

  setVault: async (vault) => {
    set({ vault, pages: [], view: { kind: "home" }, back: [], forward: [], unlocked: new Set(), ...(vault ? { vaultPicker: "welcome" as const } : {}) });
    if (!vault) return;
    await get().refreshPages();
    // Démarrage : l'accueil, la dernière page ouverte ou la note du jour, selon les réglages.
    if (usePrefs.getState().startView === "last") {
      const last = localStorage.getItem(lastPageKey(vault.id));
      const page = last ? get().pages.find((p) => p.id === last && p.trashedAt === null) : undefined;
      if (page) set({ view: { kind: "page", id: page.id } });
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
    const v = get().vault;
    if (v) localStorage.setItem(lastPageKey(v.id), id);
    set({ ...pushHistory(get(), { kind: "page", id }), searchOpen: false });
  },
  setView: (view) => set(pushHistory(get(), view)),
  back: [],
  forward: [],
  goBack: () => {
    const { forward, view } = get();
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
      const p = await api.pageCreate(parentId, title ?? (kind === "folder" ? tl("Nouveau dossier") : ""), kind);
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
