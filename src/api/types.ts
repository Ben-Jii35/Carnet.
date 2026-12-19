// Types miroirs des structures Rust (sérialisées en camelCase).

export interface PageMeta {
  id: string;
  parentId: string | null;
  kind: string;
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
  settings: { backup: BackupSettings };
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
}

export interface ImportedMarkdown {
  title: string;
  markdown: string;
  images: number;
}
