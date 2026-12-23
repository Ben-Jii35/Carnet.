/** Types de pages : texte (TipTap), base de données, dessin (Excalidraw), carte mentale. */
export type PageKind = "document" | "database" | "drawing" | "mindmap" | "folder";

// Types miroirs des structures Rust (sérialisées en camelCase).

export interface PageMeta {
  id: string;
  parentId: string | null;
  kind: PageKind;
  title: string;
  icon: string | null;
  position: number;
  isFavorite: boolean;
  isLocked: boolean;
  isTemplate: boolean;
  coverFile: string | null;
  createdAt: number;
  updatedAt: number;
  trashedAt: number | null;
}

export interface PageContent {
  pageId: string;
  format: string;
  data: unknown;
}

export interface BackupSettings {
  enabled: boolean;
  intervalMinutes: number;
  onClose: boolean;
  directory: string | null;
  keep: number;
}

export interface VaultInfo {
  id: string;
  name: string;
  path: string;
  settings: { backup: BackupSettings; security: SecuritySettings };
  /** Les nouvelles sauvegardes sont chiffrées par mot de passe. */
  backupProtected?: boolean;
}

export interface KnownVault {
  path: string;
  name: string;
  lastOpened: number;
}

export type Theme = "system" | "light" | "dark";

export interface AppConfig {
  vaults: KnownVault[];
  lastVault: string | null;
  theme: Theme | null;
  /** Au démarrage, demander quel coffre ouvrir. */
  askOnStart?: boolean;
  /** Dictionnaire personnel du correcteur. */
  spellWords?: string[];
  /** Dernière sauvegarde automatique manquée ; effacée à la prochaine réussie. */
  backupFailure?: BackupFailure | null;
}

export interface BackupFailure {
  vaultPath: string;
  message: string;
  at: number;
}

export interface Bootstrap {
  config: AppConfig;
  vault: VaultInfo | null;
  error: string | null;
}

export interface FileInfo {
  id: string;
  category: string;
  ext: string;
  mime: string;
  size: number;
  originalName: string | null;
  orphanedAt: number | null;
}

export interface TrashContent {
  pages: PageMeta[];
  files: FileInfo[];
}

export interface EmptyReport {
  pagesDeleted: number;
  filesDeleted: number;
}

export interface CleanupReport {
  untrackedFiles: string[];
  missingFiles: string[];
  orphanedFiles: string[];
  brokenRefs: { pageId: string; pageTitle: string; fileId: string }[];
}

/** Limites de la recherche ; un champ absent ne filtre rien. */
export interface SearchFilters {
  kind?: PageKind;
  category?: string;
  /** Modifiée depuis cet instant (ms). */
  since?: number;
}

export interface SearchHit {
  pageId: string;
  title: string;
  icon: string | null;
  snippet: string;
}

export interface BackupEntry {
  fileName: string;
  path: string;
  size: number;
  createdAt: number;
  protected: boolean;
}

/** Page d'une sauvegarde que l'on peut récupérer seule. */
export interface BackupPage {
  id: string;
  title: string;
  icon: string | null;
  kind: PageKind;
  parents: string[];
  updatedAt: number;
  /** Par rapport au coffre d'aujourd'hui. */
  state: "missing" | "changed" | "same";
}

export interface ImportedMarkdown {
  title: string;
  markdown: string;
  images: number;
}

// ---------- Bases de données ----------

export type PropertyType =
  | "text" | "number" | "date" | "select" | "multi_select" | "checkbox" | "url" | "relation" | "formula";

export interface Choice {
  id: string;
  name: string;
  color: string;
}

export interface PropertyOptions {
  choices?: Choice[];
  databaseId?: string; // relation
  expression?: string; // formule
  format?: "number" | "percent" | "euro"; // nombre et formule
}

export interface Property {
  id: string;
  databaseId: string;
  name: string;
  type: PropertyType;
  options: PropertyOptions;
  position: number;
}

export type ViewType = "table" | "board" | "list" | "gallery" | "calendar";

export interface Filter {
  propertyId: string; // "title" pour le titre
  op: string;
  value?: unknown;
}

export interface Sort {
  propertyId: string;
  direction: "asc" | "desc";
}

export interface ViewConfig {
  filters?: Filter[];
  /** « any » : une ligne qui passe un seul filtre suffit. Absent : tous. */
  match?: "all" | "any";
  sorts?: Sort[];
  groupBy?: string | null;
  dateProperty?: string | null;
  hidden?: string[];
  /** Ordre des colonnes du kanban, par propriété de regroupement (clés de `Group`). */
  columnOrder?: Record<string, string[]>;
  /** Largeur des colonnes du tableau en pixels, par propriété (« title » pour le nom). Absente : automatique. */
  widths?: Record<string, number>;
  /** Calcul affiché au bas de chaque colonne du tableau, par propriété (`TotalKind`). */
  totals?: Record<string, string>;
}

export interface DbView {
  id: string;
  databaseId: string;
  name: string;
  type: ViewType;
  config: ViewConfig;
  position: number;
}

export interface Row {
  page: PageMeta;
  values: Record<string, unknown>;
}

export interface Database {
  page: PageMeta;
  properties: Property[];
  views: DbView[];
  rows: Row[];
}

export interface SecuritySettings {
  /** Reverrouillage automatique après ce délai d'inactivité, en minutes (0 = jamais). */
  autoLockMinutes: number;
}

export interface LockStatus {
  unlocked: string[];
  autoLockMinutes: number;
}

export type AiProviderKind = "anthropic" | "openai" | "mistral" | "ollama" | "lmstudio" | "custom";

export interface AiProvider {
  id: string;
  kind: AiProviderKind;
  name: string;
  baseUrl: string;
  model: string;
}

export interface AiProviderView extends AiProvider {
  hasKey: boolean;
  needsKey: boolean;
  local: boolean;
}

export interface AiProviders {
  providers: AiProviderView[];
  active: string | null;
}

export type AiTask =
  | { kind: "summarize" }
  | { kind: "rephrase"; tone?: string | null }
  | { kind: "translate"; language: string }
  | { kind: "continue" }
  | { kind: "ask"; question: string }
  | { kind: "askVault"; question: string }
  | { kind: "mindmap" }
  /** Conversation qui peut modifier la page ; `blocks` : blocs sélectionnés, à partir de 1. */
  | { kind: "chat"; messages: { role: "user" | "assistant"; content: string }[]; blocks: [number, number] | null };

export interface AiRequest {
  task: AiTask;
  pageId: string | null;
  selection: string | null;
}

// --- Tâches et calendrier (V7). Dates locales : "AAAA-MM-JJ" ou "AAAA-MM-JJTHH:MM:SS".

export interface Task {
  id: string;
  uid: string;
  title: string;
  notes: string;
  done: boolean;
  /** 0 aucune, 1 basse, 2 moyenne, 3 haute. */
  priority: number;
  due: string | null;
  pageId: string | null;
  position: number;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  /** Tâche parente (un seul niveau de sous-tâches). */
  parentId: string | null;
  /** Répétition (RRULE iCalendar). */
  rrule: string | null;
}

export interface TaskInput {
  title: string;
  notes: string;
  done: boolean;
  priority: number;
  due: string | null;
  pageId: string | null;
  parentId?: string | null;
  rrule?: string | null;
}

export interface Calendar {
  id: string;
  name: string;
  color: string;
  source: "local" | "import" | "subscription";
  url: string | null;
  visible: boolean;
  refreshedAt: number | null;
  readOnly: boolean;
  eventCount: number;
}

export interface AgendaEvent {
  id: string;
  calendarId: string;
  uid: string;
  recurrenceId: string;
  title: string;
  description: string;
  location: string;
  start: string;
  /** Fin exclusive pour une journée entière (comme en iCalendar). */
  end: string | null;
  allDay: boolean;
  rrule: string | null;
  exdates: string[];
  pageId: string | null;
  reminder: number | null;
}

export interface EventInput {
  calendarId: string;
  title: string;
  description: string;
  location: string;
  start: string;
  end: string | null;
  allDay: boolean;
  rrule: string | null;
  pageId: string | null;
  /** Minutes avant le début ; -1 : aucun, `null` : réglage général. */
  reminder: number | null;
}

export interface Occurrence {
  eventId: string;
  calendarId: string;
  title: string;
  location: string;
  start: string;
  end: string;
  allDay: boolean;
  recurring: boolean;
  readOnly: boolean;
  color: string;
  pageId: string | null;
  reminder: number | null;
}

export interface ImportReport {
  calendarId: string | null;
  events: number;
  tasks: number;
}

// --- Catégories et propriétés de page (V8)

export type ItemType = "page" | "task" | "event";

export interface Category {
  id: string;
  name: string;
  color: string;
  /** Nom d'icône ; `null` : déduite du nom de la catégorie. */
  icon: string | null;
  pages: number;
  tasks: number;
  events: number;
}

export type PagePropertyType = "text" | "number" | "date" | "checkbox" | "url" | "select";

export interface PagePropertyChoice {
  id: string;
  name: string;
  color: string;
}

export interface PageProperty {
  id: string;
  name: string;
  type: PagePropertyType;
  /** `icon` absente : déduite du nom ou du type. */
  options: { choices?: PagePropertyChoice[]; icon?: string; color?: string };
  used: number;
  /** Choix absents d'une colonne du même nom dans une base de données. */
  missing?: string[];
}

export interface VersionMeta {
  id: number;
  pageId: string;
  createdAt: number;
  title: string;
  words: number;
}

export interface ImportedFile {
  folders: string[];
  /** Nom du fichier sans extension (nettoyé de l'identifiant Notion). */
  name: string;
  title: string;
  markdown: string;
  /** Chemin relatif d'origine, séparateurs `/`. */
  path: string;
}

export interface ImportedCsv {
  folders: string[];
  title: string;
  text: string;
}

export interface ImportedTree {
  files: ImportedFile[];
  csvs: ImportedCsv[];
}

export interface PageCheckbox {
  pageId: string;
  title: string;
  icon: string | null;
  index: number;
  text: string;
  checked: boolean;
  pageUpdatedAt: number;
}
