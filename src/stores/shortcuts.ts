// Raccourcis clavier personnalisables : liste des actions, lecture des touches, conflits.
// Un raccourci s'écrit « Mod+Shift+J » (Mod = Ctrl, ou ⌘ sur macOS). Sans dépendance aux préférences.
import { t } from "../i18n";

export type ShortcutGroup = "app" | "page" | "editor" | "system";

const DEFS = [
  { id: "search", group: "app", label: t("Rechercher dans le coffre"), def: "Mod+K" },
  { id: "newPage", group: "app", label: t("Nouvelle page"), def: "Mod+N" },
  { id: "journal", group: "app", label: t("Note du jour"), def: "Mod+Shift+J" },
  { id: "home", group: "app", label: t("Aller à l'accueil"), def: null },
  { id: "tasks", group: "app", label: t("Aller aux tâches"), def: null },
  { id: "calendar", group: "app", label: t("Aller au calendrier"), def: null },
  { id: "graph", group: "app", label: t("Graphe des pages"), def: "Mod+Shift+G" },
  { id: "back", group: "app", label: t("Page précédente"), def: "Mod+[" },
  { id: "forward", group: "app", label: t("Page suivante"), def: "Mod+]" },
  { id: "newTab", group: "app", label: t("Nouvel onglet"), def: "Mod+T" },
  { id: "closeTab", group: "app", label: t("Fermer l'onglet ou la page de droite"), def: "Mod+W" },
  { id: "sidebar", group: "app", label: t("Afficher ou replier la barre latérale"), def: "Mod+\\" },
  { id: "focus", group: "app", label: t("Mode focus (Échap pour quitter)"), def: "Mod+Shift+F" },
  { id: "settings", group: "app", label: t("Ouvrir les paramètres"), def: "Mod+," },
  { id: "shortcuts", group: "app", label: t("Afficher ces raccourcis"), def: "Mod+/" },
  { id: "find", group: "page", label: t("Rechercher dans la page"), def: "Mod+F" },
  { id: "replace", group: "page", label: t("Rechercher et remplacer dans la page"), def: "Mod+H" },
  { id: "outline", group: "page", label: t("Sommaire et statistiques de la page"), def: "Mod+Shift+O" },
  { id: "ai", group: "page", label: t("Assistant IA sur la page"), def: "Mod+J" },
  { id: "readOnly", group: "page", label: t("Lecture seule de la page (activer / désactiver)"), def: "Mod+Shift+L" },
  { id: "bold", group: "editor", label: t("Gras"), def: "Mod+B" },
  { id: "italic", group: "editor", label: t("Italique"), def: "Mod+I" },
  { id: "underline", group: "editor", label: t("Souligné"), def: "Mod+U" },
  { id: "strike", group: "editor", label: t("Barré"), def: "Mod+Shift+S" },
  { id: "highlight", group: "editor", label: t("Surligner la sélection"), def: "Mod+Shift+H" },
  { id: "code", group: "editor", label: t("Code dans le texte"), def: "Mod+E" },
  { id: "moveUp", group: "editor", label: t("Monter le bloc ou l'élément de liste"), def: "Alt+ArrowUp" },
  { id: "moveDown", group: "editor", label: t("Descendre le bloc ou l'élément de liste"), def: "Alt+ArrowDown" },
  { id: "duplicate", group: "editor", label: t("Dupliquer le bloc"), def: "Mod+Shift+D" },
  { id: "toggleTask", group: "editor", label: t("Cocher / décocher la case"), def: "Mod+Enter" },
  { id: "global", group: "system", label: t("Faire apparaître Carnet"), def: "Mod+Alt+N" },
] as const satisfies readonly { id: string; group: ShortcutGroup; label: string; def: string | null }[];

export type ShortcutId = (typeof DEFS)[number]["id"];
export interface ShortcutDef {
  id: ShortcutId;
  group: ShortcutGroup;
  label: string;
  def: string | null;
}
export const SHORTCUTS: readonly ShortcutDef[] = DEFS;

/** Seuls les raccourcis modifiés sont gardés ; `null` = aucun raccourci. */
export type ShortcutOverrides = Partial<Record<ShortcutId, string | null>>;
export type Bindings = Record<ShortcutId, string | null>;

export const shortcutDef = (id: ShortcutId): ShortcutDef => SHORTCUTS.find((s) => s.id === id)!;

type Platform = "mac" | "windows" | "linux";
export function platform(): Platform {
  const p = typeof navigator === "undefined" ? "" : navigator.platform.toLowerCase();
  return p.includes("mac") ? "mac" : p.startsWith("win") ? "windows" : "linux";
}

const NAMED = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "Tab", "Escape", "Backspace", "Delete", "Insert", "Home", "End", "PageUp", "PageDown"];
const FKEY = /^F([1-9]|1\d|2[0-4])$/;

type KeyInput = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"> & Partial<Pick<KeyboardEvent, "code" | "isComposing" | "getModifierState">>;

/** Raccourci tapé, sous forme « Mod+Shift+J », ou null (touche seule de modification, saisie en cours…). */
export function comboOf(e: KeyInput, os: Platform = platform()): string | null {
  if (e.isComposing) return null;
  let mod = e.ctrlKey || e.metaKey;
  let alt = e.altKey;
  let shift = e.shiftKey;
  let key = e.key;
  // AltGr sert à taper un caractère (« [ » ou « \ » en AZERTY) : il ne compte pas comme Alt.
  // Windows l'annonce comme Ctrl + Alt : Ctrl ne compte donc pas non plus.
  if (e.getModifierState?.("AltGraph")) {
    alt = false;
    if (os === "windows") mod = false;
  }
  if (os === "mac" && alt) {
    // ⌥ change le caractère tapé : on revient à la touche, sauf s'il sert à taper un symbole (« [ » en AZERTY).
    const phys = /^(?:Key|Digit)(.)$/.exec(e.code ?? "")?.[1];
    if (/^[!-/:-@[-`{-~]$/.test(key)) alt = false;
    else if (phys && !/^[a-z0-9]$/i.test(key)) key = phys;
  }
  if (key === " " || key === "\u00a0") key = "Space";
  else if (key === "+") {
    key = "Plus";
    shift = false;
  } else if ([...key].length === 1) {
    if (/^\p{L}$/u.test(key)) {
      const up = key.toUpperCase();
      if (up.length === 1) key = up;
    }
    // Chiffres et symboles : Maj dépend de la disposition du clavier, seul le caractère compte.
    else shift = false;
  } else if (!NAMED.includes(key) && !FKEY.test(key)) return null;
  return [mod && "Mod", alt && "Alt", shift && "Shift", key].filter(Boolean).join("+");
}

/** Raccourcis du système ou de l'édition de texte, à ne pas détourner. */
const RESERVED = ["Mod+C", "Mod+V", "Mod+X", "Mod+A", "Mod+Z", "Mod+Y", "Mod+Shift+Z", "Mod+Shift+V", "Mod+Q", "Alt+F4", "Alt+Tab", "Mod+Tab", "Mod+Shift+Tab"];

export type ComboProblem = "modifier" | "reserved" | "global";

/** Vérifie qu'un raccourci est utilisable ; renvoie null si tout va bien. */
export function comboProblem(combo: string, id: ShortcutId): ComboProblem | null {
  const parts = combo.split("+");
  const key = parts[parts.length - 1];
  if (!parts.includes("Mod") && !parts.includes("Alt") && !FKEY.test(key)) return "modifier";
  if (RESERVED.includes(combo)) return "reserved";
  // Le système ne connaît que les touches simples.
  if (id === "global" && !/^[A-Z0-9]$/.test(key) && !FKEY.test(key) && key !== "Space") return "global";
  return null;
}

const isCombo = (v: unknown): v is string => typeof v === "string" && /^(Mod\+)?(Alt\+)?(Shift\+)?([^\s+]|Plus|Space|[A-Z][A-Za-z0-9]+)$/.test(v);

/** Garde les raccourcis valides lus sur le disque. */
export function normalizeShortcuts(raw: unknown): ShortcutOverrides {
  const out: ShortcutOverrides = {};
  if (!raw || typeof raw !== "object") return out;
  const used = new Set<string>();
  for (const { id, def } of SHORTCUTS) {
    if (!Object.hasOwn(raw, id)) continue;
    const v = (raw as Record<string, unknown>)[id];
    if (v === def) continue;
    if (v === null) out[id] = null;
    else if (isCombo(v) && !comboProblem(v, id) && !used.has(v)) {
      out[id] = v;
      used.add(v);
    }
  }
  return out;
}

/** Raccourcis en vigueur. Un raccourci choisi l'emporte sur le même raccourci par défaut d'une autre action. */
export function resolveBindings(o: ShortcutOverrides): Bindings {
  const chosen = new Set(Object.values(o).filter(Boolean));
  const out = {} as Bindings;
  for (const { id, def } of SHORTCUTS) {
    const v = o[id];
    out[id] = v !== undefined ? v : def && chosen.has(def) ? null : def;
  }
  return out;
}

/** Action déclenchée par un raccourci. */
export function actionFor(b: Bindings, combo: string): ShortcutId | null {
  return SHORTCUTS.find((s) => b[s.id] === combo)?.id ?? null;
}

/** Donne `combo` à `id` ; l'action qui l'utilisait déjà n'a plus de raccourci. */
export function assignShortcut(o: ShortcutOverrides, id: ShortcutId, combo: string | null): ShortcutOverrides {
  const next = { ...o };
  if (combo) for (const s of SHORTCUTS) if (s.id !== id && next[s.id] === combo) next[s.id] = null;
  if (combo === shortcutDef(id).def) delete next[id];
  else next[id] = combo;
  return next;
}

const KEY_LABELS: Record<string, string> = {
  Mod: "Ctrl",
  Shift: t("Maj"),
  Plus: "+",
  Space: t("Espace"),
  Enter: t("Entrée"),
  Escape: t("Échap"),
  Backspace: t("Retour arrière"),
  Delete: t("Suppr"),
  Insert: t("Inser"),
  Home: t("Origine"),
  End: t("Fin"),
  PageUp: t("Page préc."),
  PageDown: t("Page suiv."),
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

/** Touches à afficher : « Mod+Shift+J » → ["Ctrl", "Maj", "J"]. */
export const comboKeys = (combo: string): string[] => combo.split("+").map((k) => KEY_LABELS[k] ?? k);

/** Notation du système (Tauri) : « Mod+Alt+N » → « CommandOrControl+Alt+N ». */
export const toAccelerator = (combo: string): string => combo.replace(/^Mod\+/, "CommandOrControl+");
