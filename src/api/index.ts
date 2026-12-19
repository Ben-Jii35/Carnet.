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
  pageCreate: (parentId: string | null, title = "") => invoke<T.PageMeta>("page_create", { parentId, title }),
  pageRename: (id: string, title: string) => invoke<T.PageMeta>("page_rename", { id, title }),
  pageSetIcon: (id: string, icon: string | null) => invoke<T.PageMeta>("page_set_icon", { id, icon }),
  pageSetFavorite: (id: string, favorite: boolean) => invoke<T.PageMeta>("page_set_favorite", { id, favorite }),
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
  filesScan: () => invoke<T.CleanupReport>("files_scan"),
  filesCleanup: () => invoke<T.CleanupReport>("files_cleanup"),

  search: (query: string) => invoke<T.SearchHit[]>("search", { query }),

  backupSettingsSet: (settings: T.BackupSettings) => invoke<T.VaultInfo>("backup_settings_set", { settings }),
  backupNow: () => invoke<T.BackupEntry>("backup_now"),
  backupList: () => invoke<T.BackupEntry[]>("backup_list"),
  backupRestore: (path: string) => invoke<T.VaultInfo>("backup_restore", { path }),
};

/** URL servie par le schéma `carnet://` pour un fichier du coffre. */
export function fileUrl(fileId: string): string {
  return convertFileSrc(fileId, "carnet");
}

/** Message lisible pour une erreur renvoyée par Rust ou par le navigateur. */
export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
