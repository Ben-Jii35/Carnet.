// Point d'entrée unique vers le cœur Rust. Aucun autre fichier n'appelle `invoke`.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type * as T from "./types";

export * from "./types";

export const api = {
  bootstrap: () => invoke<T.Bootstrap>("bootstrap"),
  vaultCreate: (parent: string, name: string) => invoke<T.VaultInfo>("vault_create", { parent, name }),
  vaultOpen: (path: string) => invoke<T.VaultInfo>("vault_open", { path }),
  vaultClose: () => invoke<void>("vault_close"),
  vaultForget: (path: string) => invoke<T.KnownVault[]>("vault_forget", { path }),
  vaultIsValid: (path: string) => invoke<boolean>("vault_is_valid", { path }),
  vaultRename: (name: string) => invoke<T.VaultInfo>("vault_rename", { name }),
  setTheme: (theme: T.Theme) => invoke<void>("set_theme", { theme }),

  pagesList: () => invoke<T.PageMeta[]>("pages_list"),
  pageCreate: (parentId: string | null, title = "", kind: T.PageKind = "document") =>
    invoke<T.PageMeta>("page_create", { parentId, title, kind }),
  pageRename: (id: string, title: string) => invoke<T.PageMeta>("page_rename", { id, title }),
  pageSetIcon: (id: string, icon: string | null) => invoke<T.PageMeta>("page_set_icon", { id, icon }),
  pageSetFavorite: (id: string, favorite: boolean) => invoke<T.PageMeta>("page_set_favorite", { id, favorite }),
  pageSetTemplate: (id: string, template: boolean) => invoke<T.PageMeta>("page_set_template", { id, template }),
  pageSetCover: (id: string, fileId: string | null) => invoke<T.PageMeta>("page_set_cover", { id, fileId }),
  pageBacklinks: (id: string) => invoke<T.PageMeta[]>("page_backlinks", { id }),
  pageMove: (id: string, parentId: string | null, index: number) =>
    invoke<T.PageMeta>("page_move", { id, parentId, index }),
  pageTrash: (id: string) => invoke<void>("page_trash", { id }),
  pageRestore: (id: string) => invoke<T.PageMeta>("page_restore", { id }),
  pagePurge: (id: string) => invoke<number>("page_purge", { id }),
  pageGetContent: (id: string) => invoke<T.PageContent>("page_get_content", { id }),
  pageSaveContent: (id: string, doc: unknown) => invoke<void>("page_save_content", { id, doc }),

  trashList: () => invoke<T.TrashContent>("trash_list"),
  trashEmpty: () => invoke<T.EmptyReport>("trash_empty"),

  fileImportPath: (path: string) => invoke<T.FileInfo>("file_import_path", { path }),
  fileImportBytes: async (file: File) =>
    invoke<T.FileInfo>("file_import_bytes", new Uint8Array(await file.arrayBuffer()), {
      headers: { "x-file-name": encodeURIComponent(file.name || "image.png") },
    }),
  exportWrite: async (dest: string, data: Blob | string) =>
    invoke<void>("export_write", typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(await data.arrayBuffer()), {
      headers: { "x-dest": encodeURIComponent(dest) },
    }),
  fileInfo: (id: string) => invoke<T.FileInfo>("file_info", { id }),
  fileOpen: (id: string) => invoke<void>("file_open", { id }),
  markdownExport: (markdown: string, dest: string) => invoke<number>("markdown_export", { markdown, dest }),
  markdownImport: (path: string) => invoke<T.ImportedMarkdown>("markdown_import", { path }),
  filesScan: () => invoke<T.CleanupReport>("files_scan"),
  filesCleanup: () => invoke<T.CleanupReport>("files_cleanup"),

  dbCreate: (parentId: string | null, title = "") => invoke<T.Database>("db_create", { parentId, title }),
  dbGet: (id: string) => invoke<T.Database>("db_get", { id }),
  dbAddProperty: (databaseId: string, name: string, kind: T.PropertyType, options: T.PropertyOptions = {}) =>
    invoke<T.Property>("db_add_property", { databaseId, name, kind, options }),
  dbUpdateProperty: (id: string, name: string, kind: T.PropertyType, options: T.PropertyOptions) =>
    invoke<void>("db_update_property", { id, name, kind, options }),
  dbDeleteProperty: (id: string) => invoke<void>("db_delete_property", { id }),
  dbMoveProperty: (id: string, position: number) => invoke<void>("db_move_property", { id, position }),
  dbAddView: (databaseId: string, name: string, kind: T.ViewType, config: T.ViewConfig = {}) =>
    invoke<T.DbView>("db_add_view", { databaseId, name, kind, config }),
  dbUpdateView: (id: string, name: string, kind: T.ViewType, config: T.ViewConfig) =>
    invoke<void>("db_update_view", { id, name, kind, config }),
  dbDeleteView: (id: string) => invoke<void>("db_delete_view", { id }),
  dbAddRow: (databaseId: string, title = "", values: Record<string, unknown> = {}) =>
    invoke<T.Row>("db_add_row", { databaseId, title, values }),
  dbSetValue: (pageId: string, propertyId: string, value: unknown) =>
    invoke<void>("db_set_value", { pageId, propertyId, value: value ?? null }),
  dbRowOf: (pageId: string) => invoke<{ properties: T.Property[]; row: T.Row } | null>("db_row_of", { pageId }),

  lockEnable: (id: string, password: string, hint: string | null) =>
    invoke<T.PageMeta>("lock_enable", { id, password, hint }),
  lockUnlock: (id: string, password: string) => invoke<void>("lock_unlock", { id, password }),
  lockLock: (id: string | null = null) => invoke<void>("lock_lock", { id }),
  lockChangePassword: (id: string, old: string, next: string, hint: string | null) =>
    invoke<void>("lock_change_password", { id, old, new: next, hint }),
  lockDisable: (id: string, password: string) => invoke<T.PageMeta>("lock_disable", { id, password }),
  lockStatus: () => invoke<T.LockStatus>("lock_status"),
  lockTouch: (id: string) => invoke<boolean>("lock_touch", { id }),
  lockHint: (id: string) => invoke<string | null>("lock_hint", { id }),
  lockedFileImport: async (pageId: string, file: File) =>
    invoke<T.FileInfo>("locked_file_import", new Uint8Array(await file.arrayBuffer()), {
      headers: { "x-page-id": encodeURIComponent(pageId), "x-file-name": encodeURIComponent(file.name || "fichier.bin") },
    }),
  lockedFileImportPath: (pageId: string, path: string) => invoke<T.FileInfo>("locked_file_import_path", { pageId, path }),
  securitySettingsSet: (settings: T.SecuritySettings) => invoke<T.VaultInfo>("security_settings_set", { settings }),

  aiProviders: () => invoke<T.AiProviders>("ai_providers"),
  /** `key` : non fourni = inchangée, chaîne vide = supprimée du trousseau. */
  aiProviderSave: (provider: T.AiProvider, key?: string) => invoke<T.AiProviders>("ai_provider_save", { provider, key: key ?? null }),
  aiProviderDelete: (id: string) => invoke<T.AiProviders>("ai_provider_delete", { id }),
  aiSetActive: (id: string) => invoke<T.AiProviders>("ai_set_active", { id }),
  aiModels: (id: string) => invoke<string[]>("ai_models", { id }),
  aiRun: (requestId: string, request: T.AiRequest, providerId: string | null = null) =>
    invoke<string>("ai_run", { requestId, providerId, request }),
  aiCancel: (requestId: string) => invoke<void>("ai_cancel", { requestId }),

  search: (query: string) => invoke<T.SearchHit[]>("search", { query }),

  backupSettingsSet: (settings: T.BackupSettings) => invoke<T.VaultInfo>("backup_settings_set", { settings }),
  backupNow: () => invoke<T.BackupEntry>("backup_now"),
  backupList: () => invoke<T.BackupEntry[]>("backup_list"),
  backupRestore: (path: string) => invoke<T.VaultInfo>("backup_restore", { path }),
};

/** URL servie par le schéma `carnet://` pour un fichier du coffre. */
export function fileUrl(fileId: string): string {
  // Hors de Tauri (tests, conversion sans interface) : URL symbolique.
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return `carnet://localhost/${fileId}`;
  return convertFileSrc(fileId, "carnet");
}

/** Message lisible pour une erreur renvoyée par Rust ou par le navigateur. */
export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
