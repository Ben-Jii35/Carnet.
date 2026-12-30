// Point d'entrée unique vers le cœur Rust. Aucun autre fichier n'appelle `invoke`.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { Classics } from "../components/categories/look";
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
  setAskOnStart: (ask: boolean) => invoke<void>("set_ask_on_start", { ask }),
  /** Icône près de l'horloge ; `null` la retire. */
  traySet: (labels: { open: string; quit: string } | null) => invoke<void>("tray_set", { labels }),
  windowHide: () => invoke<void>("window_hide"),
  appQuit: () => invoke<void>("app_quit"),
  /** Petite fenêtre de capture ; `look` : thème et couleur. */
  captureShow: (look: string) => invoke<void>("capture_show", { look }),
  /** Lancement de Carnet avec la session de l'ordinateur. */
  autostartGet: () => invoke<boolean>("autostart_get"),
  autostartSet: (on: boolean) => invoke<boolean>("autostart_set", { on }),
  /** Numéro de la nouvelle version, `null` si Carnet est à jour. */
  updateCheck: () => invoke<string | null>("update_check"),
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
  pageUnlinkedMentions: (id: string) => invoke<T.SearchHit[]>("page_unlinked_mentions", { id }),
  pageLinkMention: (source: string, target: string) => invoke<boolean>("page_link_mention", { source, target }),
  pageCheckboxes: (includeChecked = false) => invoke<T.PageCheckbox[]>("page_checkboxes", { includeChecked }),
  pageCheckboxSet: (pageId: string, index: number, text: string, checked: boolean) =>
    invoke<void>("page_checkbox_set", { pageId, index, text, checked }),
  pageLinksAll: () => invoke<[string, string][]>("page_links_all"),
  pageMove: (id: string, parentId: string | null, index: number) =>
    invoke<T.PageMeta>("page_move", { id, parentId, index }),
  pageReorder: (parentId: string | null, ids: string[]) => invoke<void>("page_reorder", { parentId, ids }),
  pageTrash: (id: string) => invoke<void>("page_trash", { id }),
  pageRestore: (id: string) => invoke<T.PageMeta>("page_restore", { id }),
  pagePurge: (id: string) => invoke<number>("page_purge", { id }),
  pageGetContent: (id: string) => invoke<T.PageContent>("page_get_content", { id }),
  pageSaveContent: (id: string, doc: unknown) => invoke<void>("page_save_content", { id, doc }),

  versionsList: (pageId: string) => invoke<T.VersionMeta[]>("versions_list", { pageId }),
  versionGet: (id: number) => invoke<T.PageContent>("version_get", { id }),
  versionRestore: (id: number) => invoke<string>("version_restore", { id }),
  pageFromTemplate: (id: string, parentId: string | null, title: string) => invoke<T.PageMeta>("page_from_template", { id, parentId, title }),
  pageDuplicate: (id: string) => invoke<T.PageMeta>("page_duplicate", { id }),

  trashList: () => invoke<T.TrashContent>("trash_list"),
  trashEmpty: () => invoke<T.EmptyReport>("trash_empty"),
  trashPurgeOlder: (days: number) => invoke<T.EmptyReport>("trash_purge_older", { days }),

  fileImportPath: (path: string) => invoke<T.FileInfo>("file_import_path", { path }),
  fileImportBytes: async (file: File) =>
    invoke<T.FileInfo>("file_import_bytes", new Uint8Array(await file.arrayBuffer()), {
      headers: { "x-file-name": encodeURIComponent(file.name || "image.png") },
    }),
  exportWrite: async (dest: string, data: Blob | string) =>
    invoke<void>("export_write", typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(await data.arrayBuffer()), {
      headers: { "x-dest": encodeURIComponent(dest) },
    }),
  /** Fichier Word ou Excel, à partir de ses parties. */
  zipWrite: (dest: string, parts: { path: string; text?: string; base64?: string }[]) => invoke<void>("zip_write", { dest, parts }),
  xlsxRead: (path: string) => invoke<{ name: string; rows: string[][] }[]>("xlsx_read", { path }),
  fileInfo: (id: string) => invoke<T.FileInfo>("file_info", { id }),
  fileOpen: (id: string) => invoke<void>("file_open", { id }),
  markdownExport: (markdown: string, dest: string) => invoke<number>("markdown_export", { markdown, dest }),
  markdownImport: (path: string) => invoke<T.ImportedMarkdown>("markdown_import", { path }),
  markdownExportVault: (dir: string, entries: { path: string; content: string }[]) =>
    invoke<number>("markdown_export_vault", { dir, entries }),
  /** Écrit un dossier de code dans `dir/name`. Sans `replace`, un dossier existant n'est jamais touché. */
  codeExport: (id: string, dir: string, name: string, replace: boolean) => invoke<{ folder: string; files: number }>("code_export", { id, dir, name, replace }),
  /** Fichiers et dossiers d'un dossier de code, sans leur contenu. */
  codePaths: (id: string) => invoke<{ files: string[]; folders: string[] }>("code_paths", { id }),
  /** Dossier de l'ordinateur relié à une page : lu et écrit sur place, jamais copié dans le coffre. */
  codeLinkCreate: (parentId: string | null, path: string) => invoke<T.PageMeta>("code_link_create", { parentId, path }),
  codeLinkChoose: (id: string, path: string) => invoke<void>("code_link_choose", { id, path }),
  /** Ce qu'un autre programme y a changé. À confirmer avec `codeLinkAdopt` une fois affiché. */
  codeLinkCheck: (id: string) => invoke<{ doc: unknown | null; notices: string[] } | null>("code_link_check", { id }),
  codeLinkAdopt: (id: string) => invoke<void>("code_link_adopt", { id }),
  codeLinkShow: (id: string) => invoke<void>("code_link_show", { id }),
  codeLinkImport: (id: string) => invoke<void>("code_link_import", { id }),
  /** Ouvre une de ses pages dans le navigateur du système. */
  codeOpen: (id: string, path: string) => invoke<void>("code_open", { id, path }),
  webFetch: (url: string) => invoke<{ url: string; html: string }>("web_fetch", { url }),
  fileImportUrl: (url: string) => invoke<T.FileInfo>("file_import_url", { url }),
  clipperStart: (token: string) => invoke<number>("clipper_start", { token }),
  clipperStop: () => invoke<void>("clipper_stop"),
  clipperStatus: () => invoke<boolean>("clipper_status"),
  spellCheck: (langs: string[], words: string[]) => invoke<string[]>("spell_check", { langs, words }),
  spellSuggest: (langs: string[], word: string) => invoke<string[]>("spell_suggest", { langs, word }),
  spellWordAdd: (word: string) => invoke<string[]>("spell_word_add", { word }),
  spellWordRemove: (word: string) => invoke<string[]>("spell_word_remove", { word }),
  markdownImportDir: (path: string) => invoke<T.ImportedTree>("markdown_import_dir", { path }),
  filesScan: () => invoke<T.CleanupReport>("files_scan"),
  filesCleanup: () => invoke<T.CleanupReport>("files_cleanup"),

  textFileRead: (path: string) => invoke<string>("text_file_read", { path }),
  dbCreate: (parentId: string | null, title = "") => invoke<T.Database>("db_create", { parentId, title }),
  dbGet: (id: string) => invoke<T.Database>("db_get", { id }),
  dbAddProperty: (databaseId: string, name: string, kind: T.PropertyType, options: T.PropertyOptions = {}) =>
    invoke<T.Property>("db_add_property", { databaseId, name, kind, options }),
  dbUpdateProperty: (id: string, name: string, kind: T.PropertyType, options: T.PropertyOptions) =>
    invoke<void>("db_update_property", { id, name, kind, options }),
  dbDeleteProperty: (id: string) => invoke<void>("db_delete_property", { id }),
  dbMoveProperty: (id: string, position: number) => invoke<void>("db_move_property", { id, position }),
  dbMoveView: (id: string, position: number) => invoke<void>("db_move_view", { id, position }),
  dbAddView: (databaseId: string, name: string, kind: T.ViewType, config: T.ViewConfig = {}) =>
    invoke<T.DbView>("db_add_view", { databaseId, name, kind, config }),
  dbUpdateView: (id: string, name: string, kind: T.ViewType, config: T.ViewConfig) =>
    invoke<void>("db_update_view", { id, name, kind, config }),
  dbDeleteView: (id: string) => invoke<void>("db_delete_view", { id }),
  dbAddRow: (databaseId: string, title = "", values: Record<string, unknown> = {}) =>
    invoke<T.Row>("db_add_row", { databaseId, title, values }),
  dbSetValue: (pageId: string, propertyId: string, value: unknown) =>
    invoke<void>("db_set_value", { pageId, propertyId, value: value ?? null }),
  dbSetValues: (propertyId: string, values: Record<string, unknown>) => invoke<void>("db_set_values", { propertyId, values }),
  dbRestoreProperty: (property: T.Property, values: Record<string, unknown>) => invoke<void>("db_restore_property", { property, values }),
  dbRestoreView: (view: T.DbView) => invoke<void>("db_restore_view", { view }),
  dbRowOf: (pageId: string) => invoke<{ properties: T.Property[]; row: T.Row; linked?: T.Database[] } | null>("db_row_of", { pageId }),

  /** Dates des fiches de toutes les bases, dans [from, to[. */
  dbDates: (from: string, to: string) => invoke<T.RowDate[]>("db_dates", { from, to }),
  dbDateColumns: () => invoke<T.Property[]>("db_date_columns"),

  lockEnable: (id: string, password: string, hint: string | null) =>
    invoke<T.PageMeta>("lock_enable", { id, password, hint }),
  /** Page, base ou dossier sous le mot de passe commun, déjà entré. */
  lockShare: (id: string) => invoke<T.PageMeta>("lock_share", { id }),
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
  /** Pages liées à une demande sur tout le carnet, `current` d'abord. */
  aiPages: (query: string, current: string | null) => invoke<string[]>("ai_pages", { query, current }),
  aiRun: (requestId: string, request: T.AiRequest, providerId: string | null = null) =>
    invoke<string>("ai_run", { requestId, providerId, request }),
  /** Conversation gardée d'une page ; `null` l'oublie. */
  aiChatGet: (pageId: string) => invoke<unknown>("ai_chat_get", { pageId }),
  aiChatSet: (pageId: string, data: unknown) => invoke<void>("ai_chat_set", { pageId, data }),
  aiChatsClear: () => invoke<number>("ai_chats_clear"),
  /** Lit un document joint dont le texte manque à la recherche. Faux quand il n'en reste plus. */
  filesReadNext: () => invoke<boolean>("files_read_next"),
  aiCancel: (requestId: string) => invoke<void>("ai_cancel", { requestId }),

  tasksList: () => invoke<T.Task[]>("tasks_list"),
  taskCreate: (task: T.TaskInput) => invoke<T.Task>("task_create", { task }),
  taskUpdate: (id: string, task: T.TaskInput) => invoke<T.Task>("task_update", { id, task }),
  /** Renvoie la tâche et ses sous-tâches, pour `taskRestore`. */
  taskDelete: (id: string) => invoke<T.DeletedTask[]>("task_delete", { id }),
  taskRestore: (tasks: T.DeletedTask[]) => invoke<void>("task_restore", { tasks }),
  noteLockStatus: () => invoke<T.NoteLockStatus>("note_lock_status"),
  /** Définit le mot de passe des notes, ou le change si `old` est le bon. */
  noteLockSet: (old: string | null, password: string, hint: string | null) => invoke<void>("note_lock_set", { old, password, hint }),
  noteLockUnlock: (password: string) => invoke<void>("note_lock_unlock", { password }),
  noteLockRemove: (password: string) => invoke<void>("note_lock_remove", { password }),
  taskNotesLock: (id: string, locked: boolean) => invoke<T.Task>("task_notes_lock", { id, locked }),
  taskNotesRead: (id: string) => invoke<string>("task_notes_read", { id }),
  taskNotesWrite: (id: string, notes: string) => invoke<void>("task_notes_write", { id, notes }),
  taskClearDone: () => invoke<number>("task_clear_done"),
  calendarsList: () => invoke<T.Calendar[]>("calendars_list"),
  calendarCreate: (name: string) => invoke<T.Calendar>("calendar_create", { name }),
  calendarUpdate: (id: string, name: string, color: string, visible: boolean) =>
    invoke<T.Calendar>("calendar_update", { id, name, color, visible }),
  calendarDelete: (id: string) => invoke<void>("calendar_delete", { id }),
  eventsSearch: (query: string) => invoke<T.Occurrence[]>("events_search", { query }),
  eventGet: (id: string) => invoke<T.AgendaEvent>("event_get", { id }),
  eventCreate: (event: T.EventInput) => invoke<T.AgendaEvent>("event_create", { event }),
  eventUpdate: (id: string, event: T.EventInput) => invoke<T.AgendaEvent>("event_update", { id, event }),
  eventDelete: (id: string) => invoke<void>("event_delete", { id }),
  /** « Annuler » : remet l'événement tel qu'il était, supprimé ou modifié depuis. */
  eventRestore: (event: T.AgendaEvent, categories: string[]) => invoke<T.AgendaEvent>("event_restore", { event, categories }),
  eventSkipOccurrence: (id: string, occurrence: string) =>
    invoke<T.AgendaEvent>("event_skip_occurrence", { id, occurrence }),
  /** Modifie une seule date d'une série : elle devient un événement à part, renvoyé ici. */
  eventDetach: (id: string, occurrence: string, event: T.EventInput) => invoke<T.AgendaEvent>("event_detach", { id, occurrence, event }),
  agendaRange: (from: string, to: string) => invoke<T.Occurrence[]>("agenda_range", { from, to }),
  icsImport: (path: string) => invoke<T.ImportReport>("ics_import", { path }),
  icsSubscribe: (url: string, name: string | null) => invoke<T.Calendar>("ics_subscribe", { url, name }),
  icsRefresh: (id: string) => invoke<T.Calendar>("ics_refresh", { id }),
  categoriesList: () => invoke<T.Category[]>("categories_list"),
  categoryCreate: (name: string, color: string | null = null, icon: string | null = null) => invoke<T.Category>("category_create", { name, color, icon }),
  categoryUpdate: (id: string, name: string, color: string, icon: string | null) => invoke<T.Category>("category_update", { id, name, color, icon }),
  /** Ajoute les classiques absents. Sans `force`, une seule fois par coffre. Renvoie le nombre d'ajouts. */
  classicsAdd: (classics: Classics, force: boolean) => invoke<number>("classics_add", { classics, force }),
  categoryDelete: (id: string) => invoke<void>("category_delete", { id }),
  itemCategoriesSet: (itemType: T.ItemType, itemId: string, ids: string[]) =>
    invoke<void>("item_categories_set", { itemType, itemId, ids }),
  categoriesAssignments: (itemType: T.ItemType) => invoke<Record<string, string[]>>("categories_assignments", { itemType }),
  pagePropertiesList: () => invoke<T.PageProperty[]>("page_properties_list"),
  pagePropertyCreate: (name: string, kind: T.PagePropertyType, options: T.PageProperty["options"] = {}) =>
    invoke<T.PageProperty>("page_property_create", { name, kind, options }),
  pagePropertyUpdate: (id: string, name: string, kind: T.PagePropertyType, options: T.PageProperty["options"]) =>
    invoke<T.PageProperty>("page_property_update", { id, name, kind, options }),
  pagePropertyPush: (id: string) => invoke<T.PageProperty>("page_property_push", { id }),
  pagePropertyDelete: (id: string) => invoke<void>("page_property_delete", { id }),
  pagePropertyValues: (pageId: string) => invoke<Record<string, unknown>>("page_property_values", { pageId }),
  pagePropertySet: (pageId: string, propertyId: string, value: unknown) =>
    invoke<void>("page_property_set", { pageId, propertyId, value }),
  icsExport: (path: string, calendarIds: string[], includeTasks: boolean) =>
    invoke<void>("ics_export", { path, calendarIds, includeTasks }),

  search: (query: string, filters?: T.SearchFilters) => invoke<T.SearchHit[]>("search", { query, filters }),

  backupSettingsSet: (settings: T.BackupSettings) => invoke<T.VaultInfo>("backup_settings_set", { settings }),
  backupNow: () => invoke<T.BackupEntry>("backup_now"),
  backupList: () => invoke<T.BackupEntry[]>("backup_list"),
  /** Mot de passe des prochaines sauvegardes ; `null` retire la protection. */
  backupProtect: (password: string | null) => invoke<T.VaultInfo>("backup_protect", { password }),
  backupNeedsPassword: (path: string) => invoke<boolean>("backup_needs_password", { path }),
  /** Ouvre une sauvegarde pour y choisir une page ; `backupPagesClose` la referme. */
  backupPagesOpen: (path: string, password?: string) => invoke<T.BackupPage[]>("backup_pages_open", { path, password }),
  backupPageContent: (id: string) => invoke<T.PageContent>("backup_page_content", { id }),
  /** Ajoute la page au coffre, sans rien remplacer. */
  backupPageRestore: (id: string) => invoke<T.PageMeta>("backup_page_restore", { id }),
  backupPagesClose: () => invoke<void>("backup_pages_close"),
  backupRestore: (path: string, password?: string) => invoke<T.VaultInfo>("backup_restore", { path, password }),
};

/** URL servie par le schéma `carnet://` pour un fichier du coffre. */
export function fileUrl(fileId: string): string {
  // Hors de Tauri (tests, conversion sans interface) : URL symbolique.
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return `carnet://localhost/${fileId}`;
  return convertFileSrc(fileId, "carnet");
}

/** Aperçu d'un fichier d'un dossier de code ; les liens relatifs de la page mènent aux autres fichiers. */
export const codeUrl = (pageId: string, path: string): string => `${fileUrl("")}code/${pageId}/${path.split("/").map(encodeURIComponent).join("/")}`;

/** Message lisible pour une erreur renvoyée par Rust ou par le navigateur. */
export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
