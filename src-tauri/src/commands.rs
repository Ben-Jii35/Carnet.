//! Commandes Tauri appelées par le front. Couche fine : la logique est dans les modules.

use crate::app_config::{AppConfig, KnownVault};
use crate::backup::{self, BackupEntry};
use crate::copy;
use crate::error::{AppError, Result};
use crate::files::{self, CleanupReport, FileInfo};
use crate::locked;
use crate::pages::{self, PageContent, PageMeta};
use crate::search::{self, SearchHit};
use crate::shared_lock;
use crate::spell;
use crate::state::AppState;
use crate::task_notes;
use crate::trash::{self, EmptyReport, TrashContent};
use crate::vault::{self, BackupSettings, SecuritySettings, Vault, VaultInfo};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::State;

type St<'a> = State<'a, Arc<AppState>>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    pub config: AppConfig,
    pub vault: Option<VaultInfo>,
    pub error: Option<String>,
}

fn set_vault(state: &AppState, v: Vault) -> Result<VaultInfo> {
    let info = v.info();
    {
        let mut c = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
        c.touch(&info.path, &info.name);
    }
    state.save_config()?;
    *state.vault.lock().map_err(|_| AppError::Invalid("verrou".into()))? = Some(v);
    *state.last_backup.lock().map_err(|_| AppError::Invalid("verrou".into()))? = None;
    Ok(info)
}

/// Au démarrage : rouvre le dernier coffre s'il existe encore.
#[tauri::command]
pub fn bootstrap(state: St) -> Result<Bootstrap> {
    let last = {
        let c = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
        if c.ask_on_start { None } else { c.last_vault.clone() }
    };
    let mut error = None;
    let mut vault = None;
    if state.vault.lock().map_err(|_| AppError::Invalid("verrou".into()))?.is_some() {
        vault = Some(state.with_vault(|v| Ok(v.info()))?);
    } else if let Some(p) = last {
        match Vault::open(&PathBuf::from(&p)) {
            Ok(v) => vault = Some(set_vault(&state, v)?),
            Err(e) => error = Some(format!("Impossible de rouvrir le coffre {p} : {e}")),
        }
    }
    let config = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?.clone();
    Ok(Bootstrap { config, vault, error })
}

#[tauri::command]
pub fn vault_create(state: St, parent: String, name: String) -> Result<VaultInfo> {
    let v = Vault::create(&PathBuf::from(parent), &name)?;
    set_vault(&state, v)
}

#[tauri::command]
pub fn vault_open(state: St, path: String) -> Result<VaultInfo> {
    // Coffre déjà ouvert ici : rien à rouvrir (il est verrouillé par cette fenêtre).
    let same = |a: &std::path::Path| a.canonicalize().ok().zip(PathBuf::from(&path).canonicalize().ok()).is_some_and(|(a, b)| a == b);
    let current = state.vault.lock().map_err(|_| AppError::Invalid("verrou".into()))?.as_ref().filter(|v| same(&v.root)).map(Vault::info);
    if let Some(info) = current {
        return Ok(info);
    }
    let v = Vault::open(&PathBuf::from(path))?;
    set_vault(&state, v)
}

#[tauri::command]
pub fn vault_close(state: St) -> Result<()> {
    *state.vault.lock().map_err(|_| AppError::Invalid("verrou".into()))? = None;
    let mut c = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
    c.last_vault = None;
    drop(c);
    state.save_config()
}

#[tauri::command]
pub fn vault_forget(state: St, path: String) -> Result<Vec<KnownVault>> {
    let mut c = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
    c.forget(&path);
    let list = c.vaults.clone();
    drop(c);
    state.save_config()?;
    Ok(list)
}

#[tauri::command]
pub fn vault_is_valid(path: String) -> bool {
    vault::is_vault(&PathBuf::from(path))
}

#[tauri::command]
pub fn vault_rename(state: St, name: String) -> Result<VaultInfo> {
    let info = state.with_vault(|v| {
        let name = name.trim();
        if name.is_empty() {
            return Err(AppError::Invalid("Le nom du coffre est vide".into()));
        }
        v.config.name = name.to_string();
        v.save_config()?;
        Ok(v.info())
    })?;
    state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?.touch(&info.path, &info.name);
    state.save_config()?;
    Ok(info)
}

#[tauri::command]
pub fn set_ask_on_start(state: St, ask: bool) -> Result<()> {
    state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?.ask_on_start = ask;
    state.save_config()
}

#[tauri::command]
pub fn set_theme(state: St, theme: String) -> Result<()> {
    state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?.theme = Some(theme);
    state.save_config()
}

// ---------- Pages ----------

#[tauri::command]
pub fn pages_list(state: St) -> Result<Vec<PageMeta>> {
    state.with_vault(|v| {
        shared_lock::settle(v)?;
        pages::list(&v.conn)
    })
}

#[tauri::command]
pub fn page_create(state: St, parent_id: Option<String>, title: Option<String>, kind: Option<String>) -> Result<PageMeta> {
    let kind = kind.as_deref().unwrap_or(pages::KIND_DOCUMENT);
    if kind == "database" {
        return Err(crate::error::AppError::Invalid("Utiliser db_create".into()));
    }
    state.with_vault(|v| {
        shared_lock::check_parent(v, parent_id.as_deref())?;
        let p = pages::create(&v.conn, parent_id.as_deref(), title.as_deref().unwrap_or(""), kind)?;
        settled(v, p)
    })
}

#[tauri::command]
pub fn page_rename(state: St, id: String, title: String) -> Result<PageMeta> {
    state.with_vault(|v| pages::rename(&v.conn, &id, &title))
}

#[tauri::command]
pub fn page_set_icon(state: St, id: String, icon: Option<String>) -> Result<PageMeta> {
    state.with_vault(|v| pages::set_icon(&v.conn, &id, icon.as_deref()))
}

#[tauri::command]
pub fn page_set_favorite(state: St, id: String, favorite: bool) -> Result<PageMeta> {
    state.with_vault(|v| pages::set_favorite(&v.conn, &id, favorite))
}

#[tauri::command]
pub fn page_set_template(state: St, id: String, template: bool) -> Result<PageMeta> {
    state.with_vault(|v| pages::set_template(&v.conn, &id, template))
}

#[tauri::command]
pub fn page_set_cover(state: St, id: String, file_id: Option<String>) -> Result<PageMeta> {
    state.with_vault(|v| {
        if pages::get(&v.conn, &id)?.is_locked {
            return Err(AppError::Invalid("Une page verrouillée n'a pas de couverture (elle serait visible en clair)".into()));
        }
        pages::set_cover(&mut v.conn, &id, file_id.as_deref())
    })
}

#[tauri::command]
pub fn page_backlinks(state: St, id: String) -> Result<Vec<PageMeta>> {
    state.with_vault(|v| pages::backlinks(&v.conn, &id))
}

#[tauri::command]
pub fn page_unlinked_mentions(state: St, id: String) -> Result<Vec<SearchHit>> {
    state.with_vault(|v| search::unlinked_mentions(&v.conn, &id, 20))
}

#[tauri::command]
pub fn page_link_mention(state: St, source: String, target: String) -> Result<bool> {
    state.with_vault(|v| pages::link_mention(&mut v.conn, &source, &target))
}

#[tauri::command]
pub fn page_checkboxes(state: St, include_checked: bool) -> Result<Vec<crate::checklist::PageCheckbox>> {
    state.with_vault(|v| crate::checklist::list(&v.conn, include_checked, 300))
}

#[tauri::command]
pub fn page_checkbox_set(state: St, page_id: String, index: usize, text: String, checked: bool) -> Result<()> {
    state.with_vault(|v| crate::checklist::set(&mut v.conn, &page_id, index, &text, checked))
}

#[tauri::command]
pub fn page_links_all(state: St) -> Result<Vec<(String, String)>> {
    state.with_vault(|v| pages::all_links(&v.conn))
}

#[tauri::command]
pub fn page_move(state: St, id: String, parent_id: Option<String>, index: usize) -> Result<PageMeta> {
    state.with_vault(|v| {
        shared_lock::check_move(v, &id, parent_id.as_deref())?;
        let p = pages::move_page(&v.conn, &id, parent_id.as_deref(), index)?;
        settled(v, p)
    })
}

#[tauri::command]
pub fn page_reorder(state: St, parent_id: Option<String>, ids: Vec<String>) -> Result<()> {
    state.with_vault(|v| pages::reorder(&mut v.conn, parent_id.as_deref(), &ids))
}

#[tauri::command]
pub fn page_trash(state: St, id: String) -> Result<()> {
    state.with_vault(|v| pages::trash(&v.conn, &id))
}

#[tauri::command]
pub fn page_restore(state: St, id: String) -> Result<PageMeta> {
    state.with_vault(|v| pages::restore(&v.conn, &id))
}

#[tauri::command]
pub fn page_purge(state: St, id: String) -> Result<usize> {
    crate::code::clear_browser_copies();
    state.with_vault(|v| {
        pages::purge(&v.conn, &id)?;
        files::purge_orphans(v)
    })
}

#[tauri::command]
pub fn page_get_content(state: St, id: String) -> Result<PageContent> {
    let mut content = state.with_vault(|v| {
        if pages::get(&v.conn, &id)?.is_locked {
            locked::get_content(v, &id)
        } else {
            pages::get_content(&v.conn, &id)
        }
    })?;
    // Dossier relié : ses fichiers sont sur l'ordinateur, le coffre n'en garde que le nom.
    if let Some(name) = content.data["link"].as_str() {
        content.data = match state.with_link(&id, |l| l.read())? {
            Some(doc) => doc,
            None => crate::code_link::missing(&state.linked_folder(&id).map_or(name.to_string(), |p| crate::code_link::display(&p))),
        };
    }
    Ok(content)
}

/// Relie un dossier de l'ordinateur, choisi par l'utilisateur, à une nouvelle page.
#[tauri::command(async)]
pub fn code_link_create(state: St, parent_id: Option<String>, path: String) -> Result<PageMeta> {
    let root = crate::code_link::check_root(&PathBuf::from(path))?;
    let name = root.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let page = state.with_vault(|v| {
        shared_lock::check_parent(v, parent_id.as_deref())?;
        let p = pages::create(&v.conn, parent_id.as_deref(), &name, pages::KIND_CODE)?;
        pages::save_content_raw(&mut v.conn, &p.id, &serde_json::json!({ "files": [], "link": name }))?;
        settled(v, p)
    })?;
    link_folder(&state, &page.id, &root)?;
    Ok(page)
}

fn link_folder(state: &St, page_id: &str, root: &std::path::Path) -> Result<()> {
    if let Ok(mut c) = state.config.lock() {
        c.linked_folders.insert(page_id.to_string(), crate::code_link::display(root));
    }
    state.save_config()
}

/// Choisit à nouveau le dossier d'une page : déplacé, ou coffre ouvert sur un autre ordinateur.
#[tauri::command(async)]
pub fn code_link_choose(state: St, id: String, path: String) -> Result<()> {
    let root = crate::code_link::check_root(&PathBuf::from(path))?;
    link_folder(&state, &id, &root)
}

/// Ce qui a changé dans le dossier sans Carnet, à afficher puis à confirmer avec `code_link_adopt`.
#[tauri::command(async)]
pub fn code_link_check(state: St, id: String) -> Result<Option<crate::code_link::Checked>> {
    state.with_link(&id, |l| l.check())
}

#[tauri::command]
pub fn code_link_adopt(state: St, id: String) -> Result<()> {
    state.with_link(&id, |l| {
        l.adopt();
        Ok(())
    })?;
    Ok(())
}

/// Montre le dossier relié dans l'explorateur de fichiers du système.
#[tauri::command(async)]
pub fn code_link_show(app: tauri::AppHandle, state: St, id: String) -> Result<()> {
    use tauri_plugin_opener::OpenerExt;
    let root = state.linked_folder(&id).ok_or_else(|| AppError::NotFound("dossier relié".into()))?;
    app.opener().open_path(root.to_string_lossy(), None::<&str>).map_err(|e| AppError::Invalid(format!("Impossible d'ouvrir le dossier : {e}")))
}

/// Copie le dossier relié dans le coffre : la page redevient un dossier de code ordinaire. Rien ne
/// change sur l'ordinateur.
#[tauri::command(async)]
pub fn code_link_import(state: St, id: String) -> Result<()> {
    let doc = state.with_link(&id, |l| l.read())?.ok_or_else(|| AppError::NotFound("dossier relié".into()))?;
    let doc = serde_json::json!({ "files": doc["files"], "folders": doc["folders"] });
    state.with_vault(|v| {
        if pages::get(&v.conn, &id)?.is_locked {
            locked::save_content(v, &id, &doc)
        } else {
            pages::save_content_raw(&mut v.conn, &id, &doc)
        }
    })?;
    if let Ok(mut c) = state.config.lock() {
        c.linked_folders.remove(&id);
    }
    if let Ok(mut l) = state.code_links.lock() {
        l.remove(&id);
    }
    state.save_config()
}

#[tauri::command]
pub fn versions_list(state: St, page_id: String) -> Result<Vec<crate::versions::VersionMeta>> {
    state.with_vault(|v| crate::versions::list(&v.conn, &page_id))
}

#[tauri::command]
pub fn version_get(state: St, id: i64) -> Result<PageContent> {
    state.with_vault(|v| crate::versions::get(&v.conn, id))
}

#[tauri::command]
pub fn version_restore(state: St, id: i64) -> Result<String> {
    state.with_vault(|v| crate::versions::restore(&mut v.conn, id))
}

#[tauri::command]
pub fn page_duplicate(state: St, id: String) -> Result<PageMeta> {
    state.with_vault(|v| {
        let p = copy::duplicate(&mut v.conn, &id)?;
        settled(v, p)
    })
}

#[tauri::command]
pub fn page_from_template(state: St, id: String, parent_id: Option<String>, title: String) -> Result<PageMeta> {
    state.with_vault(|v| {
        shared_lock::check_parent(v, parent_id.as_deref())?;
        let p = copy::from_template(&mut v.conn, &id, parent_id.as_deref(), &title)?;
        settled(v, p)
    })
}

#[tauri::command]
pub fn page_save_content(state: St, id: String, doc: serde_json::Value) -> Result<()> {
    if state.linked_folder(&id).is_some() {
        return match state.with_link(&id, |l| l.write(&doc, &crate::code_link::to_trash))? {
            Some(()) => Ok(()),
            None => Err(AppError::NotFound("le dossier relié à cette page".into())),
        };
    }
    state.with_vault(|v| {
        if pages::get(&v.conn, &id)?.is_locked {
            locked::save_content(v, &id, &doc)
        } else {
            pages::save_content(&mut v.conn, &id, &doc)
        }
    })
}

// ---------- Corbeille ----------

#[tauri::command]
pub fn trash_list(state: St) -> Result<TrashContent> {
    state.with_vault(|v| trash::list(&v.conn))
}

#[tauri::command]
pub fn trash_empty(state: St) -> Result<EmptyReport> {
    crate::code::clear_browser_copies();
    state.with_vault(trash::empty)
}

/// Supprime définitivement ce qui est dans la corbeille depuis plus de `days` jours.
#[tauri::command]
pub fn trash_purge_older(state: St, days: u32) -> Result<EmptyReport> {
    let cutoff = crate::util::now_ms() - i64::from(days.max(1)) * 86_400_000;
    state.with_vault(|v| trash::purge_before(v, cutoff))
}

// ---------- Fichiers ----------

#[tauri::command]
pub fn file_import_path(state: St, path: String) -> Result<FileInfo> {
    state.with_vault(|v| files::import_path(v, &PathBuf::from(path)))
}

/// Import d'octets bruts (collage, glisser-déposer). Le corps de la requête est binaire
/// et le nom du fichier est passé, encodé en URI, dans l'en-tête `x-file-name`.
#[tauri::command]
pub fn file_import_bytes(state: St, request: tauri::ipc::Request) -> Result<FileInfo> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::Invalid("Corps binaire attendu".into()));
    };
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|h| h.to_str().ok())
        .map(crate::util::percent_decode)
        .unwrap_or_else(|| "fichier.bin".into());
    state.with_vault(|v| files::import_bytes(v, &name, bytes))
}

/// Écrit un export (PNG, SVG…) à l'emplacement choisi par l'utilisateur dans la boîte
/// « Enregistrer sous ». Corps binaire, chemin encodé en URI dans `x-dest`.
#[tauri::command]
pub fn export_write(request: tauri::ipc::Request) -> Result<()> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::Invalid("Corps binaire attendu".into()));
    };
    let dest = request
        .headers()
        .get("x-dest")
        .and_then(|h| h.to_str().ok())
        .map(crate::util::percent_decode)
        .ok_or_else(|| AppError::Invalid("Destination manquante".into()))?;
    std::fs::write(&dest, bytes)?;
    Ok(())
}

/// Partie d'un fichier Word ou Excel : du XML, ou une image.
#[derive(serde::Deserialize)]
pub struct ZipPart {
    path: String,
    text: Option<String>,
    base64: Option<String>,
}

/// Écrit un fichier Word ou Excel (une archive) à l'emplacement choisi dans « Enregistrer sous ».
#[tauri::command(async)]
pub fn zip_write(dest: String, parts: Vec<ZipPart>) -> Result<()> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::io::Write;
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    for p in parts {
        let bytes = match p.base64 {
            Some(b) => STANDARD.decode(b).map_err(|_| AppError::Invalid("Image illisible".into()))?,
            None => p.text.unwrap_or_default().into_bytes(),
        };
        zip.start_file(p.path, zip::write::SimpleFileOptions::default())?;
        zip.write_all(&bytes)?;
    }
    // Écrit d'un coup : un fichier ouvert dans Word donne une erreur, pas un document à moitié écrit.
    std::fs::write(dest, zip.finish()?.into_inner())?;
    Ok(())
}

/// Feuilles d'un classeur Excel choisi par l'utilisateur.
#[tauri::command(async)]
pub fn xlsx_read(path: String) -> Result<Vec<crate::xlsx::Sheet>> {
    crate::xlsx::read(&std::fs::read(path)?)
}

/// Lit un fichier texte choisi par l'utilisateur (import CSV), 20 Mo au plus.
#[tauri::command]
pub fn text_file_read(path: String) -> Result<String> {
    let meta = std::fs::metadata(&path)?;
    if meta.len() > 20 * 1024 * 1024 {
        return Err(AppError::Invalid("Fichier trop volumineux (20 Mo au plus)".into()));
    }
    let bytes = std::fs::read(&path)?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(text.strip_prefix('\u{feff}').unwrap_or(&text).to_string())
}

#[tauri::command]
pub fn file_info(state: St, id: String) -> Result<FileInfo> {
    if locked::is_locked_file_id(&id) {
        return state.with_vault(|v| {
            let f = locked::read_file(v, &id)?;
            let ext = f.name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
            Ok(FileInfo {
                id: id.clone(),
                category: "attachments".into(),
                ext,
                mime: f.mime,
                size: f.bytes.len() as i64,
                original_name: Some(f.name),
                orphaned_at: None,
            })
        });
    }
    state.with_vault(|v| files::get(&v.conn, &id)?.ok_or_else(|| AppError::NotFound(id.clone())))
}

/// Ouvre un fichier du coffre avec l'application par défaut du système.
#[tauri::command]
pub fn file_open(app: tauri::AppHandle, state: St, id: String) -> Result<()> {
    use tauri_plugin_opener::OpenerExt;
    if locked::is_locked_file_id(&id) {
        // L'ouvrir dans une autre application exigerait d'en écrire une copie en clair.
        return Err(AppError::Invalid(
            "Les fichiers d'une page verrouillée ne s'ouvrent pas hors de Carnet (ils devraient être déchiffrés sur le disque).".into(),
        ));
    }
    let path = state.with_vault(|v| {
        let f = files::get(&v.conn, &id)?.ok_or_else(|| AppError::NotFound(id.clone()))?;
        Ok(files::file_path(&v.files_dir(), &f))
    })?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| AppError::Invalid(format!("Impossible d'ouvrir le fichier : {e}")))
}

#[tauri::command]
pub fn markdown_export(state: St, markdown: String, dest: String) -> Result<usize> {
    state.with_vault(|v| crate::markdown::export(v, &markdown, &PathBuf::from(dest)))
}

#[tauri::command(async)]
pub fn markdown_export_vault(state: St, dir: String, entries: Vec<crate::markdown::ExportEntry>) -> Result<usize> {
    state.with_vault(|v| crate::markdown::export_many(v, &PathBuf::from(dir), &entries))
}

/// Écrit un dossier de code sur le disque. Sans `replace`, un dossier existant n'est jamais touché.
#[tauri::command(async)]
pub fn code_export(state: St, id: String, dir: String, name: String, replace: bool) -> Result<crate::code::Exported> {
    let doc = page_get_content(state, id)?.data;
    crate::code::export(&doc, &PathBuf::from(dir), &name, replace)
}

/// Noms des fichiers et dossiers d'un dossier de code. Une page verrouillée doit être ouverte.
#[tauri::command]
pub fn code_paths(state: St, id: String) -> Result<crate::code::Paths> {
    Ok(crate::code::paths(&page_get_content(state, id)?.data))
}

/// Ouvre une page d'un dossier de code dans le navigateur du système (copie temporaire).
#[tauri::command(async)]
pub fn code_open(app: tauri::AppHandle, state: St, id: String, path: String) -> Result<()> {
    use tauri_plugin_opener::OpenerExt;
    if state.with_vault(|v| Ok(pages::get(&v.conn, &id)?.is_locked))? {
        return Err(AppError::Invalid("Une page verrouillée ne s'ouvre pas dans le navigateur : il faudrait en écrire une copie en clair.".into()));
    }
    let file = match state.with_link(&id, |l| Ok(crate::code_link::file(l.root(), &path)))? {
        // Dossier de l'ordinateur : la vraie page, sans copie.
        Some(f) => f.ok_or_else(|| AppError::NotFound(path.clone()))?,
        None => crate::code::export_for_browser(&state.with_vault(|v| pages::get_content(&v.conn, &id))?.data, &id, &path)?,
    };
    app.opener().open_path(file.to_string_lossy(), None::<&str>).map_err(|e| AppError::Invalid(format!("Impossible d'ouvrir le navigateur : {e}")))
}

#[tauri::command(async)]
pub fn markdown_import_dir(state: St, path: String) -> Result<crate::markdown::ImportedTree> {
    state.with_vault(|v| crate::markdown::import_dir(v, &PathBuf::from(path)))
}

#[tauri::command]
pub fn markdown_import(state: St, path: String) -> Result<crate::markdown::ImportedMarkdown> {
    state.with_vault(|v| crate::markdown::import(v, &PathBuf::from(path)))
}

#[tauri::command]
pub fn files_scan(state: St) -> Result<CleanupReport> {
    state.with_vault(|v| files::scan(v))
}

#[tauri::command]
pub fn files_cleanup(state: St) -> Result<CleanupReport> {
    state.with_vault(|v| files::cleanup(v))
}

// ---------- Recherche ----------

#[tauri::command]
pub fn search(state: St, query: String, filters: Option<search::Filters>) -> Result<Vec<SearchHit>> {
    state.with_vault(|v| search::search_filtered(&v.conn, &query, &filters.unwrap_or_default(), 30))
}

// ---------- Sauvegardes ----------

#[tauri::command]
pub fn backup_settings_set(state: St, settings: BackupSettings) -> Result<VaultInfo> {
    state.with_vault(|v| {
        if settings.keep == 0 {
            return Err(AppError::Invalid("Il faut conserver au moins une sauvegarde".into()));
        }
        v.config.settings.backup = settings;
        v.save_config()?;
        Ok(v.info())
    })
}

#[tauri::command]
pub fn backup_now(state: St, app: tauri::AppHandle) -> Result<BackupEntry> {
    let (path, e) = state.with_vault(|v| Ok((v.info().path, backup::create(v)?)))?;
    if crate::state::note_backup(&state, &path, None) {
        crate::state::emit_backup(&state, &app);
    }
    *state.last_backup.lock().map_err(|_| AppError::Invalid("verrou".into()))? = Some(crate::util::now_ms());
    Ok(e)
}

#[tauri::command]
pub fn backup_list(state: St) -> Result<Vec<BackupEntry>> {
    state.with_vault(|v| backup::list(v))
}

/// Protège les prochaines sauvegardes par ce mot de passe, ou retire la protection.
#[tauri::command(async)]
pub fn backup_protect(state: St, password: Option<String>) -> Result<VaultInfo> {
    let lock = password.map(|p| crate::backup_lock::Protection::new(&p, crate::crypto::DEFAULT_KDF)).transpose()?;
    state.with_vault(|v| {
        v.config.backup_lock = lock;
        v.save_config()?;
        // La sauvegarde « à la fermeture » doit suivre le nouveau réglage, même sans autre changement.
        v.closed_at = None;
        Ok(v.info())
    })
}

/// Vrai si le mot de passe est à demander avant de restaurer cette archive.
#[tauri::command(async)]
pub fn backup_needs_password(state: St, path: String) -> Result<bool> {
    state.with_vault(|v| crate::backup_lock::needs_password(&PathBuf::from(path), v.config.backup_lock.as_ref()))
}

/// Ouvre une sauvegarde et liste les pages à y récupérer. [`backup_pages_close`] la referme.
#[tauri::command(async)]
pub fn backup_pages_open(state: St, path: String, password: Option<String>) -> Result<Vec<crate::backup_pages::BackupPage>> {
    state.with_vault(|v| {
        let mut slot = state.open_backup.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
        // L'ancienne d'abord : fermée après, elle effacerait le dossier de la nouvelle.
        slot.take();
        let b = crate::backup_pages::OpenBackup::open(v, &PathBuf::from(path), password.as_deref())?;
        let list = b.list(v)?;
        *slot = Some(b);
        Ok(list)
    })
}

fn with_open_backup<T>(state: &St, f: impl FnOnce(&crate::backup_pages::OpenBackup) -> Result<T>) -> Result<T> {
    let slot = state.open_backup.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
    f(slot.as_ref().ok_or_else(|| AppError::Invalid("Sauvegarde fermée".into()))?)
}

#[tauri::command(async)]
pub fn backup_page_content(state: St, id: String) -> Result<PageContent> {
    with_open_backup(&state, |b| b.content(&id))
}

#[tauri::command(async)]
pub fn backup_page_restore(state: St, id: String) -> Result<PageMeta> {
    state.with_vault(|v| with_open_backup(&state, |b| b.restore(v, &id)))
}

#[tauri::command(async)]
pub fn backup_pages_close(state: St) -> Result<()> {
    state.open_backup.lock().map_err(|_| AppError::Invalid("verrou".into()))?.take();
    Ok(())
}

#[tauri::command(async)]
pub fn backup_restore(state: St, path: String, password: Option<String>) -> Result<VaultInfo> {
    let mut guard = state.vault.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
    let v = guard.take().ok_or(AppError::NoVault)?;
    let root = v.root.clone();
    match backup::restore_with(v, &PathBuf::from(path), password.as_deref()) {
        Ok((nv, _safety)) => {
            let info = nv.info();
            *guard = Some(nv);
            Ok(info)
        }
        Err(e) => {
            // Le coffre a été fermé : on le rouvre tel quel.
            *guard = Vault::open(&root).ok();
            Err(e)
        }
    }
}

/// Appelé à la fermeture de la fenêtre.
pub fn on_exit(state: &AppState) {
    crate::code::clear_browser_copies();
    if let Err(e) = crate::state::backup_on_close(state) {
        log::error!("Sauvegarde à la fermeture échouée : {e}");
    }
}

// ---------- Bases de données ----------

use crate::databases::{self, Database, Property, Row, View};
use serde_json::Value;
use std::collections::HashMap;

#[tauri::command]
pub fn db_create(state: St, parent_id: Option<String>, title: Option<String>) -> Result<Database> {
    state.with_vault(|v| {
        shared_lock::check_parent(v, parent_id.as_deref())?;
        let id = databases::create(&mut v.conn, parent_id.as_deref(), title.as_deref().unwrap_or(""))?.page.id;
        shared_lock::settle(v)?;
        shared_lock::database(v, &id)
    })
}

#[tauri::command]
pub fn db_get(state: St, id: String) -> Result<Database> {
    state.with_vault(|v| shared_lock::database(v, &id))
}

#[tauri::command]
pub fn db_add_property(state: St, database_id: String, name: String, kind: String, options: Value) -> Result<Property> {
    state.with_vault(|v| databases::add_property(&v.conn, &database_id, &name, &kind, &options))
}

#[tauri::command]
pub fn db_update_property(state: St, id: String, name: String, kind: String, options: Value) -> Result<()> {
    state.with_vault(|v| shared_lock::update_property(v, &id, &name, &kind, &options))
}

#[tauri::command]
pub fn db_delete_property(state: St, id: String) -> Result<()> {
    state.with_vault(|v| shared_lock::delete_property(v, &id))
}

#[tauri::command]
pub fn db_move_view(state: St, id: String, position: f64) -> Result<()> {
    state.with_vault(|v| databases::move_view(&v.conn, &id, position))
}

#[tauri::command]
pub fn db_move_property(state: St, id: String, position: f64) -> Result<()> {
    state.with_vault(|v| databases::move_property(&v.conn, &id, position))
}

#[tauri::command]
pub fn db_add_view(state: St, database_id: String, name: String, kind: String, config: Value) -> Result<View> {
    state.with_vault(|v| databases::add_view(&v.conn, &database_id, &name, &kind, &config))
}

#[tauri::command]
pub fn db_update_view(state: St, id: String, name: String, kind: String, config: Value) -> Result<()> {
    state.with_vault(|v| databases::update_view(&v.conn, &id, &name, &kind, &config))
}

#[tauri::command]
pub fn db_delete_view(state: St, id: String) -> Result<()> {
    state.with_vault(|v| databases::delete_view(&v.conn, &id))
}

#[tauri::command]
pub fn db_add_row(state: St, database_id: String, title: Option<String>, values: Option<HashMap<String, Value>>) -> Result<Row> {
    state.with_vault(|v| {
        shared_lock::add_row(v, &database_id, title.as_deref().unwrap_or(""), &values.unwrap_or_default())
    })
}

#[tauri::command]
pub fn db_set_value(state: St, page_id: String, property_id: String, value: Value) -> Result<()> {
    state.with_vault(|v| shared_lock::set_value(v, &page_id, &property_id, &value))
}

#[tauri::command]
pub fn db_set_values(state: St, property_id: String, values: HashMap<String, Value>) -> Result<()> {
    state.with_vault(|v| shared_lock::set_values(v, &property_id, &values))
}

#[tauri::command]
pub fn db_restore_property(state: St, property: Property, values: HashMap<String, Value>) -> Result<()> {
    state.with_vault(|v| shared_lock::restore_property(v, &property, &values))
}

#[tauri::command]
pub fn db_restore_view(state: St, view: View) -> Result<()> {
    state.with_vault(|v| databases::restore_view(&v.conn, &view))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RowOf {
    pub properties: Vec<Property>,
    pub row: Row,
    pub linked: Vec<Database>,
}

#[tauri::command]
pub fn db_row_of(state: St, page_id: String) -> Result<Option<RowOf>> {
    state.with_vault(|v| Ok(shared_lock::row_of(v, &page_id)?.map(|(properties, row, linked)| RowOf { properties, row, linked })))
}

#[tauri::command]
pub fn db_dates(state: St, from: String, to: String) -> Result<Vec<databases::RowDate>> {
    state.with_vault(|v| databases::dates(&v.conn, &from, &to))
}

#[tauri::command]
pub fn db_date_columns(state: St) -> Result<Vec<Property>> {
    state.with_vault(|v| databases::date_columns(&v.conn))
}

// ---------- V5 : pages verrouillées ----------
// Commandes asynchrones : la dérivation Argon2id prend quelques centaines de
// millisecondes et ne doit pas figer l'interface.

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LockStatus {
    pub unlocked: Vec<String>,
    pub auto_lock_minutes: u64,
}

#[tauri::command(async)]
pub fn lock_enable(state: St, id: String, password: String, hint: Option<String>) -> Result<PageMeta> {
    forget_previews(&state);
    state.with_vault(|v| locked::enable(v, &id, &password, hint.as_deref(), crate::crypto::DEFAULT_KDF))
}

/// L'aperçu d'un dossier de code ne doit rien garder en clair, ni sa copie pour le navigateur.
fn forget_previews(state: &St) {
    crate::code::clear_browser_copies();
    if let Ok(mut c) = state.code_preview.lock() {
        *c = None;
    }
}

/// Verrouille une page, une base ou un dossier avec le mot de passe commun, déjà entré.
#[tauri::command(async)]
pub fn lock_share(state: St, id: String) -> Result<PageMeta> {
    forget_previews(&state);
    state.with_vault(|v| shared_lock::lock(v, &id))
}

/// Page à jour, chiffrée si elle vient d'arriver dans un dossier ou une base verrouillés.
fn settled(v: &mut crate::vault::Vault, page: PageMeta) -> Result<PageMeta> {
    shared_lock::settle(v)?;
    pages::get(&v.conn, &page.id)
}

fn is_shared(v: &crate::vault::Vault, id: &str) -> bool {
    pages::get(&v.conn, id).is_ok_and(|p| p.shared_lock)
}

#[tauri::command(async)]
pub fn lock_unlock(state: St, id: String, password: String) -> Result<()> {
    state.with_vault(|v| if is_shared(v, &id) { task_notes::unlock(v, &password) } else { locked::unlock(v, &id, &password) })
}

/// Reverrouille une page (ou toutes si `id` est absent) : la clé est effacée de la mémoire.
#[tauri::command]
pub fn lock_lock(state: St, id: Option<String>) -> Result<()> {
    state.with_vault(|v| {
        match id {
            Some(i) if is_shared(v, &i) => v.keys.remove(task_notes::KEY_ID),
            Some(i) => v.keys.remove(&i),
            None => v.keys.clear(),
        }
        Ok(())
    })
}

#[tauri::command(async)]
pub fn lock_change_password(state: St, id: String, old: String, new: String, hint: Option<String>) -> Result<()> {
    state.with_vault(|v| {
        if is_shared(v, &id) {
            task_notes::set_password(v, Some(&old), &new, hint.as_deref(), crate::crypto::DEFAULT_KDF)
        } else {
            locked::change_password(v, &id, &old, &new, hint.as_deref())
        }
    })
}

#[tauri::command(async)]
pub fn lock_disable(state: St, id: String, password: String) -> Result<PageMeta> {
    state.with_vault(|v| if is_shared(v, &id) { shared_lock::unlock_for_good(v, &id, &password) } else { locked::disable(v, &id, &password) })
}

#[tauri::command]
pub fn lock_status(state: St) -> Result<LockStatus> {
    state.with_vault(|v| {
        Ok(LockStatus { unlocked: v.keys.unlocked(), auto_lock_minutes: v.config.settings.security.auto_lock_minutes })
    })
}

/// Signale une activité sur une page déverrouillée (repousse le reverrouillage automatique).
#[tauri::command]
pub fn lock_touch(state: St, id: String) -> Result<bool> {
    state.with_vault(|v| Ok(shared_lock::is_open(v, &id)))
}

#[tauri::command]
pub fn lock_hint(state: St, id: String) -> Result<Option<String>> {
    state.with_vault(|v| if is_shared(v, &id) { Ok(task_notes::status(&v.conn)?.hint) } else { locked::hint(&v.conn, &id) })
}

#[tauri::command]
pub fn locked_file_import(state: St, request: tauri::ipc::Request) -> Result<FileInfo> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::Invalid("Corps binaire attendu".into()));
    };
    let header = |k: &str| request.headers().get(k).and_then(|h| h.to_str().ok()).map(crate::util::percent_decode);
    let page_id = header("x-page-id").ok_or_else(|| AppError::Invalid("Page manquante".into()))?;
    let name = header("x-file-name").unwrap_or_else(|| "fichier.bin".into());
    state.with_vault(|v| locked::import_file(v, &page_id, &name, bytes))
}

#[tauri::command]
pub fn locked_file_import_path(state: St, page_id: String, path: String) -> Result<FileInfo> {
    let p = PathBuf::from(&path);
    let bytes = std::fs::read(&p)?;
    let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("fichier").to_string();
    state.with_vault(|v| locked::import_file(v, &page_id, &name, &bytes))
}

#[tauri::command]
pub fn security_settings_set(state: St, settings: SecuritySettings) -> Result<VaultInfo> {
    state.with_vault(|v| {
        v.config.settings.security = settings;
        v.save_config()?;
        Ok(v.info())
    })
}

// ---------- V6 : assistant IA ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProviders {
    pub providers: Vec<crate::ai::ProviderView>,
    pub active: Option<String>,
}

fn ai_list(state: &AppState) -> Result<AiProviders> {
    // Copie de la configuration : le trousseau n'est jamais interrogé verrou tenu.
    let ai = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?.ai.clone();
    Ok(AiProviders { providers: ai.providers.iter().map(crate::ai::view).collect(), active: ai.active })
}

#[tauri::command]
pub fn ai_providers(state: St) -> Result<AiProviders> {
    ai_list(&state)
}

/// Ajoute ou modifie un fournisseur. `key` : `None` = inchangée, `""` = supprimée.
#[tauri::command(async)]
pub fn ai_provider_save(state: St, provider: crate::ai::Provider, key: Option<String>) -> Result<AiProviders> {
    let mut p = provider;
    if p.id.trim().is_empty() {
        p.id = crate::util::new_id();
    }
    if p.base_url.trim().is_empty() {
        p.base_url = p.kind.default_base_url().into();
    }
    if p.name.trim().is_empty() {
        return Err(AppError::Invalid("Donne un nom au fournisseur".into()));
    }
    if let Some(k) = key {
        crate::ai::set_key(&p.id, &k)?;
    }
    {
        let mut c = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
        match c.ai.providers.iter_mut().find(|x| x.id == p.id) {
            Some(x) => *x = p.clone(),
            None => c.ai.providers.push(p.clone()),
        }
        if c.ai.active.is_none() {
            c.ai.active = Some(p.id.clone());
        }
    }
    state.save_config()?;
    ai_list(&state)
}

#[tauri::command(async)]
pub fn ai_provider_delete(state: St, id: String) -> Result<AiProviders> {
    crate::ai::delete_key(&id)?;
    {
        let mut c = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
        c.ai.providers.retain(|p| p.id != id);
        if c.ai.active.as_deref() == Some(id.as_str()) {
            c.ai.active = c.ai.providers.first().map(|p| p.id.clone());
        }
    }
    state.save_config()?;
    ai_list(&state)
}

#[tauri::command]
pub fn ai_set_active(state: St, id: String) -> Result<AiProviders> {
    {
        let mut c = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
        if !c.ai.providers.iter().any(|p| p.id == id) {
            return Err(AppError::NotFound(id));
        }
        c.ai.active = Some(id);
    }
    state.save_config()?;
    ai_list(&state)
}

fn provider_and_key(state: &AppState, id: Option<&str>) -> Result<(crate::ai::Provider, Option<String>)> {
    let p = {
        let c = state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
        crate::ai::find_provider(&c.ai, id)?.clone()
    };
    // Un serveur local n'a pas besoin du trousseau : son absence n'est pas une erreur.
    let key = if p.kind.needs_key() {
        crate::ai::get_key(&p.id)?
    } else if p.kind.may_have_key() {
        crate::ai::get_key(&p.id).ok().flatten()
    } else {
        None
    };
    Ok((p, key))
}

#[tauri::command]
pub async fn ai_models(state: St<'_>, id: String) -> Result<Vec<String>> {
    let (p, key) = provider_and_key(&state, Some(&id))?;
    crate::ai::client::list_models(&p, key).await.map_err(AppError::Invalid)
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiChunk<'a> {
    request_id: &'a str,
    delta: &'a str,
}

/// Pages à donner à l'IA pour une demande sur tout le carnet (jamais verrouillées).
#[tauri::command]
pub fn ai_pages(state: St, query: String, current: Option<String>) -> Result<Vec<String>> {
    state.with_vault(|v| crate::ai_pages::relevant(&v.conn, &query, current.as_deref()))
}

/// Envoie une demande à l'IA. Le texte arrive par l'événement `ai-chunk` ; la réponse
/// complète est renvoyée à la fin. Le contenu envoyé est construit ici, depuis la base.
#[tauri::command]
pub async fn ai_run(
    app: tauri::AppHandle,
    state: St<'_>,
    request_id: String,
    provider_id: Option<String>,
    request: crate::ai::AiRequest,
) -> Result<String> {
    use tauri::Emitter;
    let mut linked = HashMap::new();
    for id in request.pages.iter().filter(|id| state.linked_folder(id).is_some()) {
        // Lu à part : la page affichée garde ses propres repères.
        if let Some(root) = state.with_link(id, |l| Ok(l.root().to_path_buf()))? {
            linked.insert(id.clone(), crate::code_link::Link::open(root).read()?);
        }
    }
    let prompt = state.with_vault(|v| crate::ai::build_prompt_with(&v.conn, &request, &linked))?;
    let (provider, key) = provider_and_key(&state, provider_id.as_deref())?;
    let (tx, rx) = tokio::sync::oneshot::channel();
    state.ai_runs.lock().map_err(|_| AppError::Invalid("verrou".into()))?.insert(request_id.clone(), tx);
    let rid = request_id.clone();
    let run = crate::ai::client::stream(&provider, key, &prompt, |delta| {
        let _ = app.emit("ai-chunk", AiChunk { request_id: &rid, delta });
    });
    let res = tokio::select! {
        r = run => r.map_err(AppError::Invalid),
        _ = rx => Err(AppError::Invalid("Annulé".into())),
    };
    if let Ok(mut m) = state.ai_runs.lock() {
        m.remove(&request_id);
    }
    res
}

#[tauri::command]
pub fn ai_chat_get(state: St, page_id: String) -> Result<Option<serde_json::Value>> {
    state.with_vault(|v| crate::ai::chat_get(&v.conn, &page_id))
}

#[tauri::command]
pub fn ai_chat_set(state: St, page_id: String, data: Option<serde_json::Value>) -> Result<()> {
    state.with_vault(|v| crate::ai::chat_set(&v.conn, &page_id, data.as_ref()))
}

/// Oublie toutes les conversations gardées. Renvoie leur nombre.
#[tauri::command]
pub fn ai_chats_clear(state: St) -> Result<usize> {
    state.with_vault(|v| crate::ai::chats_clear(&v.conn))
}

/// Lit un document joint avant que Carnet ne sache chercher dedans. Faux quand il n'en reste plus.
/// Un seul par appel : le coffre reste libre entre deux.
#[tauri::command(async)]
pub fn files_read_next(state: St) -> Result<bool> {
    state.with_vault(|v| match files::next_unread(&v.conn)? {
        Some(id) => files::read_text(v, &id).map(|()| true),
        None => Ok(false),
    })
}

#[tauri::command]
pub fn ai_cancel(state: St, request_id: String) -> Result<()> {
    if let Some(tx) = state.ai_runs.lock().map_err(|_| AppError::Invalid("verrou".into()))?.remove(&request_id) {
        let _ = tx.send(());
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Tâches et calendrier (V7)

use crate::agenda::{self, Calendar, Event, EventInput, ImportReport, Occurrence, Task, TaskInput};

#[tauri::command]
pub fn tasks_list(state: St) -> Result<Vec<Task>> {
    state.with_vault(|v| agenda::task_list(&v.conn))
}

#[tauri::command]
pub fn task_create(state: St, task: TaskInput) -> Result<Task> {
    state.with_vault(|v| agenda::task_create(&v.conn, &task))
}

#[tauri::command]
pub fn task_update(state: St, id: String, task: TaskInput) -> Result<Task> {
    state.with_vault(|v| agenda::task_update(&v.conn, &id, &task))
}

#[tauri::command]
pub fn task_delete(state: St, id: String) -> Result<Vec<agenda::DeletedTask>> {
    state.with_vault(|v| agenda::task_delete(&v.conn, &id))
}

#[tauri::command]
pub fn task_restore(state: St, tasks: Vec<agenda::DeletedTask>) -> Result<()> {
    state.with_vault(|v| agenda::task_restore(&mut v.conn, &tasks))
}

// Notes de tâche verrouillées. Asynchrones quand un mot de passe est dérivé (Argon2id).

#[tauri::command]
pub fn note_lock_status(state: St) -> Result<task_notes::Status> {
    state.with_vault(|v| task_notes::status(&v.conn))
}

#[tauri::command(async)]
pub fn note_lock_set(state: St, old: Option<String>, password: String, hint: Option<String>) -> Result<()> {
    state.with_vault(|v| task_notes::set_password(v, old.as_deref(), &password, hint.as_deref(), crate::crypto::DEFAULT_KDF))
}

#[tauri::command(async)]
pub fn note_lock_unlock(state: St, password: String) -> Result<()> {
    state.with_vault(|v| task_notes::unlock(v, &password))
}

#[tauri::command(async)]
pub fn note_lock_remove(state: St, password: String) -> Result<()> {
    state.with_vault(|v| task_notes::remove_password(v, &password))
}

#[tauri::command]
pub fn task_notes_lock(state: St, id: String, locked: bool) -> Result<Task> {
    state.with_vault(|v| task_notes::set_locked(v, &id, locked))
}

#[tauri::command]
pub fn task_notes_read(state: St, id: String) -> Result<String> {
    state.with_vault(|v| task_notes::read(v, &id))
}

#[tauri::command]
pub fn task_notes_write(state: St, id: String, notes: String) -> Result<()> {
    state.with_vault(|v| task_notes::write(v, &id, &notes))
}

#[tauri::command]
pub fn task_clear_done(state: St) -> Result<usize> {
    state.with_vault(|v| agenda::task_clear_done(&v.conn))
}

#[tauri::command]
pub fn calendars_list(state: St) -> Result<Vec<Calendar>> {
    state.with_vault(|v| agenda::calendar_list(&v.conn))
}

#[tauri::command]
pub fn calendar_create(state: St, name: String) -> Result<Calendar> {
    state.with_vault(|v| agenda::calendar_create(&v.conn, &name))
}

#[tauri::command]
pub fn calendar_update(state: St, id: String, name: String, color: String, visible: bool) -> Result<Calendar> {
    state.with_vault(|v| agenda::calendar_update(&v.conn, &id, &name, &color, visible))
}

#[tauri::command]
pub fn calendar_delete(state: St, id: String) -> Result<()> {
    state.with_vault(|v| agenda::calendar_delete(&v.conn, &id))
}

#[tauri::command]
pub fn event_get(state: St, id: String) -> Result<Event> {
    state.with_vault(|v| agenda::event_get(&v.conn, &id))
}

#[tauri::command]
pub fn events_search(state: St, query: String) -> Result<Vec<Occurrence>> {
    state.with_vault(|v| agenda::search(&v.conn, &query, 6))
}

#[tauri::command]
pub fn event_create(state: St, event: EventInput) -> Result<Event> {
    state.with_vault(|v| agenda::event_create(&v.conn, &event))
}

#[tauri::command]
pub fn event_update(state: St, id: String, event: EventInput) -> Result<Event> {
    state.with_vault(|v| agenda::event_update(&v.conn, &id, &event))
}

#[tauri::command]
pub fn event_delete(state: St, id: String) -> Result<()> {
    state.with_vault(|v| agenda::event_delete(&v.conn, &id))
}

#[tauri::command]
pub fn event_restore(state: St, event: agenda::Event, categories: Vec<String>) -> Result<agenda::Event> {
    state.with_vault(|v| agenda::event_restore(&mut v.conn, &event, &categories))
}

#[tauri::command]
pub fn event_skip_occurrence(state: St, id: String, occurrence: String) -> Result<Event> {
    state.with_vault(|v| agenda::event_skip_occurrence(&v.conn, &id, &occurrence))
}

#[tauri::command]
pub fn event_detach(state: St, id: String, occurrence: String, event: EventInput) -> Result<Event> {
    state.with_vault(|v| agenda::event_detach(&mut v.conn, &id, &occurrence, &event))
}

#[tauri::command]
pub fn agenda_range(state: St, from: String, to: String) -> Result<Vec<Occurrence>> {
    state.with_vault(|v| agenda::range(&v.conn, &from, &to))
}

const ICS_MAX_BYTES: u64 = 20 * 1024 * 1024;

#[tauri::command]
pub fn ics_import(state: St, path: String) -> Result<ImportReport> {
    let p = PathBuf::from(&path);
    if std::fs::metadata(&p)?.len() > ICS_MAX_BYTES {
        return Err(AppError::Invalid("Fichier trop volumineux.".into()));
    }
    let bytes = std::fs::read(&p)?;
    let text = String::from_utf8_lossy(&bytes);
    let name = p.file_stem().and_then(|s| s.to_str()).unwrap_or("Calendrier importé").to_string();
    state.with_vault(|v| agenda::import_ics(&mut v.conn, &text, &name))
}

/// Télécharge un calendrier. Rien d'autre que l'adresse donnée n'est envoyé.
async fn fetch_ics(url: &str) -> Result<String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .user_agent("Carnet")
        .build()
        .map_err(|e| AppError::Invalid(e.to_string()))?;
    let resp = client
        .get(url)
        .header("accept", "text/calendar, */*;q=0.5")
        .send()
        .await
        .map_err(|e| AppError::Invalid(format!("Téléchargement impossible : {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Invalid(format!("Le serveur a répondu {}", resp.status())));
    }
    if resp.content_length().is_some_and(|n| n > ICS_MAX_BYTES) {
        return Err(AppError::Invalid("Calendrier trop volumineux.".into()));
    }
    let mut body = Vec::new();
    let mut stream = resp.bytes_stream();
    use futures_util::StreamExt;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| AppError::Invalid(format!("Téléchargement interrompu : {e}")))?;
        body.extend_from_slice(&chunk);
        if body.len() as u64 > ICS_MAX_BYTES {
            return Err(AppError::Invalid("Calendrier trop volumineux.".into()));
        }
    }
    Ok(String::from_utf8_lossy(&body).into_owned())
}

#[tauri::command]
pub async fn ics_subscribe(state: St<'_>, url: String, name: Option<String>) -> Result<Calendar> {
    let url = agenda::normalize_url(&url)?;
    let text = fetch_ics(&url).await?;
    state.with_vault(|v| agenda::subscribe(&mut v.conn, &url, name.as_deref(), &text))
}

#[tauri::command]
pub async fn ics_refresh(state: St<'_>, id: String) -> Result<Calendar> {
    let url = state.with_vault(|v| agenda::calendar_get(&v.conn, &id))?.url.ok_or_else(|| AppError::Invalid("Pas d'adresse d'abonnement.".into()))?;
    let text = fetch_ics(&url).await?;
    state.with_vault(|v| agenda::refresh_subscription(&mut v.conn, &id, &text))
}

#[tauri::command]
pub fn ics_export(state: St, path: String, calendar_ids: Vec<String>, include_tasks: bool) -> Result<()> {
    let text = state.with_vault(|v| agenda::export_ics(&v.conn, &calendar_ids, include_tasks))?;
    std::fs::write(PathBuf::from(path), text)?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Catégories et propriétés de page (V8)

use crate::categories::{self, Category, ItemType, PageProperty};

#[tauri::command]
pub fn categories_list(state: St) -> Result<Vec<Category>> {
    state.with_vault(|v| categories::list(&v.conn))
}

#[tauri::command]
pub fn category_create(state: St, name: String, color: Option<String>, icon: Option<String>) -> Result<Category> {
    state.with_vault(|v| categories::create(&v.conn, &name, color.as_deref(), icon.as_deref()))
}

#[tauri::command]
pub fn category_update(state: St, id: String, name: String, color: String, icon: Option<String>) -> Result<Category> {
    state.with_vault(|v| categories::update(&v.conn, &id, &name, &color, icon.as_deref()))
}

#[tauri::command]
pub fn category_delete(state: St, id: String) -> Result<()> {
    state.with_vault(|v| categories::delete(&v.conn, &id))
}

/// Ajoute les catégories et propriétés classiques. Sans `force`, une seule fois par coffre.
#[tauri::command]
pub fn classics_add(state: St, classics: categories::Classics, force: bool) -> Result<usize> {
    state.with_vault(|v| {
        if v.config.classics_added && !force {
            return Ok(0);
        }
        let added = categories::add_classics(&mut v.conn, &classics, force)?;
        if !v.config.classics_added {
            v.config.classics_added = true;
            v.save_config()?;
        }
        Ok(added)
    })
}

#[tauri::command]
pub fn item_categories_set(state: St, item_type: ItemType, item_id: String, ids: Vec<String>) -> Result<()> {
    state.with_vault(|v| categories::set_item(&mut v.conn, item_type, &item_id, &ids))
}

#[tauri::command]
pub fn categories_assignments(state: St, item_type: ItemType) -> Result<std::collections::HashMap<String, Vec<String>>> {
    state.with_vault(|v| categories::assignments(&v.conn, item_type))
}

#[tauri::command]
pub fn page_properties_list(state: St) -> Result<Vec<PageProperty>> {
    state.with_vault(|v| categories::properties(&v.conn))
}

#[tauri::command]
pub fn page_property_create(state: St, name: String, kind: String, options: serde_json::Value) -> Result<PageProperty> {
    state.with_vault(|v| categories::property_create(&v.conn, &name, &kind, &options))
}

#[tauri::command]
pub fn page_property_update(state: St, id: String, name: String, kind: String, options: serde_json::Value) -> Result<PageProperty> {
    state.with_vault(|v| categories::property_update(&mut v.conn, &id, &name, &kind, &options))
}

#[tauri::command]
pub fn page_property_push(state: St, id: String) -> Result<PageProperty> {
    state.with_vault(|v| categories::property_push(&mut v.conn, &id))
}

#[tauri::command]
pub fn page_property_delete(state: St, id: String) -> Result<()> {
    state.with_vault(|v| categories::property_delete(&v.conn, &id))
}

#[tauri::command]
pub fn page_property_values(state: St, page_id: String) -> Result<std::collections::HashMap<String, serde_json::Value>> {
    state.with_vault(|v| categories::page_values(&v.conn, &page_id))
}

#[tauri::command]
pub fn page_property_set(state: St, page_id: String, property_id: String, value: serde_json::Value) -> Result<()> {
    state.with_vault(|v| categories::set_page_value(&v.conn, &page_id, &property_id, &value))
}

// ---------- Web clipper ----------

#[tauri::command]
pub async fn web_fetch(url: String) -> Result<crate::clipper::FetchedPage> {
    crate::clipper::fetch_page(&url).await
}

/// Télécharge une image du web et la range dans le coffre.
#[tauri::command]
pub async fn file_import_url(state: St<'_>, url: String) -> Result<FileInfo> {
    let (name, bytes) = crate::clipper::fetch_image(&url).await?;
    state.with_vault(|v| files::import_bytes(v, &name, &bytes))
}

/// Démarre la réception des pages envoyées par l'extension (événement `web-clip`).
#[tauri::command]
pub fn clipper_start(app: tauri::AppHandle, state: St, token: String) -> Result<u16> {
    use tauri::Emitter;
    if token.len() < 16 {
        return Err(AppError::Invalid("Jeton trop court".into()));
    }
    state.clip_server.start(token, move |clip| {
        let _ = app.emit("web-clip", clip);
    })?;
    Ok(crate::clipper::PORT)
}

#[tauri::command]
pub fn clipper_stop(state: St) {
    state.clip_server.stop();
}

#[tauri::command]
pub fn clipper_status(state: St) -> bool {
    state.clip_server.running()
}

// ---------- Correcteur ----------

fn spell_words(state: &AppState) -> Result<Vec<String>> {
    Ok(state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?.spell_words.clone())
}

/// Mots mal orthographiés parmi `words`. Hors du fil principal : le premier appel charge le dictionnaire.
#[tauri::command(async)]
pub fn spell_check(state: St, langs: Vec<String>, words: Vec<String>) -> Result<Vec<String>> {
    Ok(spell::misspelled(&langs, &spell_words(&state)?, words))
}

#[tauri::command(async)]
pub fn spell_suggest(langs: Vec<String>, word: String) -> Vec<String> {
    spell::suggest(&langs, &word)
}

/// Ajoute un mot au dictionnaire personnel et renvoie la liste à jour.
#[tauri::command]
pub fn spell_word_add(state: St, word: String) -> Result<Vec<String>> {
    spell::add_word(&mut state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?.spell_words, &word);
    state.save_config()?;
    spell_words(&state)
}

#[tauri::command]
pub fn spell_word_remove(state: St, word: String) -> Result<Vec<String>> {
    state.config.lock().map_err(|_| AppError::Invalid("verrou".into()))?.spell_words.retain(|w| *w != word);
    state.save_config()?;
    spell_words(&state)
}
