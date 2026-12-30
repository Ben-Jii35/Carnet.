// Dossiers de code ouverts dans l'interface : leur arborescence (barre latérale et explorateur),
// leurs onglets, et le nom en cours de saisie. Le contenu, lui, vit dans `CodeView` ou dans le coffre.
import { create } from "zustand";
import { api } from "../api";
import { isInside, parentsOf, pathsOf, previewPath, type CodeDoc, type CodePaths } from "../components/code/model";
import { currentPage, useApp } from "./app";

/** Où l'arborescence est affichée : un nom se saisit là où on l'a demandé. */
export type CodeSite = "sidebar" | "explorer";

export interface CodeEditing {
  pageId: string;
  site: CodeSite;
  kind: "file" | "folder" | "rename";
  /** Dossier qui reçoit le nouveau fichier, ou chemin à renommer. */
  path: string;
}

export interface Reveal {
  pageId: string;
  path: string;
  line: number;
  from?: number;
  to?: number;
}

interface CodeStore {
  trees: Record<string, CodePaths>;
  /** Fichier affiché. */
  active: Record<string, string | null>;
  tabs: Record<string, string[]>;
  /** Dossiers repliés. */
  closed: Record<string, ReadonlySet<string>>;
  editing: CodeEditing | null;
  /** Ligne à montrer dès que son fichier est affiché. */
  reveal: Reveal | null;
  /** Compte les ouvertures demandées : rouvrir le même fichier doit le montrer, même en mode Aperçu. */
  asked: number;
  load: (pageId: string) => Promise<void>;
  publish: (pageId: string, doc: CodeDoc) => void;
  /** Affiche un fichier dans un onglet, et la page si elle ne l'est pas. */
  open: (pageId: string, path: string, at?: Omit<Reveal, "pageId" | "path">) => void;
  closeTab: (pageId: string, path: string) => void;
  toggle: (pageId: string, folder: string, open?: boolean) => void;
  collapse: (pageId: string, folders: string[]) => void;
  edit: (editing: CodeEditing | null) => void;
  /** Suit des fichiers renommés ou retirés, et affiche `open` s'il existe. */
  sync: (pageId: string, doc: CodeDoc, hint?: { renames?: ReadonlyMap<string, string>; moved?: { from: string; to: string }; open?: string | null }) => void;
}

const same = (a: CodePaths | undefined, b: CodePaths) => !!a && a.files.length === b.files.length && a.folders.length === b.folders.length && a.files.every((f, i) => f === b.files[i]) && a.folders.every((f, i) => f === b.folders[i]);

export const useCode = create<CodeStore>((set, get) => ({
  trees: {},
  active: {},
  tabs: {},
  closed: {},
  editing: null,
  reveal: null,
  asked: 0,

  load: async (pageId) => {
    const paths = await api.codePaths(pageId);
    if (!same(get().trees[pageId], paths)) set((s) => ({ trees: { ...s.trees, [pageId]: paths } }));
  },
  publish: (pageId, doc) => {
    const paths = pathsOf(doc);
    if (!same(get().trees[pageId], paths)) set((s) => ({ trees: { ...s.trees, [pageId]: paths } }));
  },
  open: (pageId, path, at) => {
    const closed = new Set(get().closed[pageId]);
    // Les dossiers qui mènent au fichier se déplient.
    parentsOf(path).forEach((d) => closed.delete(d));
    set((s) => ({
      asked: s.asked + 1,
      active: { ...s.active, [pageId]: path },
      tabs: { ...s.tabs, [pageId]: (s.tabs[pageId] ?? []).includes(path) ? s.tabs[pageId] : [...(s.tabs[pageId] ?? []), path] },
      closed: { ...s.closed, [pageId]: closed },
      ...(at && { reveal: { pageId, path, ...at } }),
    }));
    if (currentPage() !== pageId) useApp.getState().openPage(pageId);
  },
  closeTab: (pageId, path) =>
    set((s) => {
      const tabs = s.tabs[pageId] ?? [];
      const at = tabs.indexOf(path);
      const left = tabs.filter((p) => p !== path);
      return { tabs: { ...s.tabs, [pageId]: left }, active: { ...s.active, [pageId]: s.active[pageId] === path ? (left[Math.min(at, left.length - 1)] ?? null) : s.active[pageId] } };
    }),
  toggle: (pageId, folder, open) =>
    set((s) => {
      const closed = new Set(s.closed[pageId]);
      if (open ?? closed.has(folder)) closed.delete(folder);
      else closed.add(folder);
      return { closed: { ...s.closed, [pageId]: closed } };
    }),
  collapse: (pageId, folders) => set((s) => ({ closed: { ...s.closed, [pageId]: new Set(folders) } })),
  edit: (editing) => {
    // Le champ de saisie doit être visible : les dossiers qui le contiennent se déplient.
    if (editing?.path) [...parentsOf(editing.path), ...(editing.kind === "rename" ? [] : [editing.path])].forEach((d) => get().toggle(editing.pageId, d, true));
    set({ editing });
  },
  sync: (pageId, doc, { renames, moved, open: wanted } = {}) => {
    if (moved)
      set((s) => ({ closed: { ...s.closed, [pageId]: new Set([...(s.closed[pageId] ?? [])].map((d) => (isInside(d, moved.from) ? moved.to + d.slice(moved.from.length) : d))) } }));
    const files = new Set(doc.files.map((f) => f.path));
    const byFold = new Map(doc.files.map((f) => [f.path.toLowerCase(), f.path]));
    // Un fichier peut aussi n'avoir changé que de casse.
    const now = (p: string) => renames?.get(p) ?? (files.has(p) ? p : byFold.get(p.toLowerCase()));
    get().publish(pageId, doc);
    // Jamais ouvert : ses onglets se choisiront à la première ouverture.
    if (!get().tabs[pageId] && !wanted) return;
    set((s) => {
      const tabs = [...new Set((s.tabs[pageId] ?? []).map(now).filter((p): p is string => !!p && files.has(p)))];
      const current = s.active[pageId];
      const target = (wanted ? now(wanted) : undefined) ?? (current ? now(current) : undefined);
      const active = target && files.has(target) ? target : (tabs.at(-1) ?? null);
      if (active && !tabs.includes(active)) tabs.push(active);
      return { tabs: { ...s.tabs, [pageId]: tabs }, active: { ...s.active, [pageId]: active } };
    });
  },
}));

/** Première ouverture d'un dossier : sa page d'entrée dans un onglet. */
export function startTabs(pageId: string, doc: CodeDoc) {
  const { tabs, sync } = useCode.getState();
  sync(pageId, doc, { open: tabs[pageId] ? null : (previewPath(doc, null) ?? doc.files[0]?.path ?? null) });
}
