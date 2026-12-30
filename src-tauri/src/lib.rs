//! Carnet. — cœur Rust de l'application.

pub mod agenda;
pub mod ai;
pub mod ai_pages;
pub mod app_config;
pub mod background;
pub mod backup;
pub mod backup_lock;
pub mod backup_pages;
pub mod categories;
pub mod checklist;
pub mod clipper;
pub mod code;
pub mod code_link;
pub mod commands;
pub mod copy;
pub mod crypto;
pub mod databases;
pub mod db;
pub mod doc_text;
pub mod error;
pub mod files;
pub mod ical;
pub mod locked;
pub mod markdown;
pub mod page_blocks;
pub mod pages;
pub mod search;
pub mod shared_lock;
pub mod spell;
pub mod state;
pub mod task_notes;
pub mod trash;
pub mod update;
pub mod util;
pub mod vault;
pub mod versions;
pub mod xlsx;

use state::AppState;
use std::sync::Arc;
use tauri::http::{Response, StatusCode};
use tauri::Manager;

/// Aperçu d'un dossier de code : `code/<page>/<chemin>`. Une page verrouillée doit être ouverte.
fn serve_code(state: &AppState, rest: &str) -> Option<Response<Vec<u8>>> {
    let (id, path) = rest.split_once('/')?;
    if state.linked_folder(id).is_some() {
        let open = state.with_vault(|v| Ok(!pages::get(&v.conn, id)?.is_locked || shared_lock::is_open(v, id))).ok()?;
        let root = state.with_link(id, |l| Ok(l.root().to_path_buf())).ok()?.filter(|_| open)?;
        return code_response(code::serve_linked(&root, id, &util::percent_decode(path))?);
    }
    let mut cache = state.code_preview.lock().ok()?;
    let doc = state
        .with_vault(|v| {
            let page = pages::get(&v.conn, id)?;
            if page.is_locked {
                *cache = None;
                return Ok(Arc::new(locked::get_content(v, id)?));
            }
            if let Some((_, _, doc)) = cache.as_ref().filter(|(p, at, _)| *p == page.id && *at == page.updated_at) {
                return Ok(doc.clone());
            }
            let doc = Arc::new(pages::get_content(&v.conn, id)?);
            *cache = Some((page.id, page.updated_at, doc.clone()));
            Ok(doc)
        })
        .ok()
        .filter(|c| c.format == pages::FORMAT_CODE)?;
    drop(cache);
    code_response(code::serve(&doc.data, id, &util::percent_decode(path))?)
}

fn code_response(f: code::Served) -> Option<Response<Vec<u8>>> {
    Response::builder()
        .header("Content-Type", f.mime)
        .header("Content-Security-Policy", f.csp)
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .header("Access-Control-Allow-Origin", "*")
        .body(f.body)
        .ok()
}

/// Sert les fichiers du coffre ouvert : `carnet://localhost/<fileId>`
/// (`http://carnet.localhost/<fileId>` sous Windows).
fn serve_file(state: &AppState, path: &str) -> Response<Vec<u8>> {
    let id = path.trim_start_matches('/');
    let id = id.split(['?', '#']).next().unwrap_or("");
    let not_found = || Response::builder().status(StatusCode::NOT_FOUND).body(Vec::new()).unwrap();
    if let Some(rest) = id.strip_prefix("code/") {
        return serve_code(state, rest).unwrap_or_else(not_found);
    }
    if locked::is_locked_file_id(id) {
        // Fichier d'une page verrouillée : déchiffré en mémoire, jamais mis en cache.
        return match state.with_vault(|v| locked::read_file(v, id)) {
            Ok(f) => Response::builder()
                .header("Content-Type", f.mime)
                .header("Cache-Control", "no-store")
                .header("Access-Control-Allow-Origin", "*")
                .body(f.bytes)
                .unwrap(),
            Err(_) => Response::builder().status(StatusCode::FORBIDDEN).body(Vec::new()).unwrap(),
        };
    }
    if !id.chars().all(|c| c.is_ascii_hexdigit()) || id.len() != 64 {
        return not_found();
    }
    let res = state.with_vault(|v| {
        let f = files::get(&v.conn, id)?.ok_or_else(|| error::AppError::NotFound(id.into()))?;
        let bytes = std::fs::read(files::file_path(&v.files_dir(), &f))?;
        Ok((f.mime, bytes))
    });
    match res {
        Ok((mime, bytes)) => Response::builder()
            .header("Content-Type", mime)
            .header("Cache-Control", "max-age=31536000, immutable")
            .header("Access-Control-Allow-Origin", "*")
            .body(bytes)
            .unwrap(),
        Err(_) => not_found(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut context = tauri::generate_context!();
    if background::starts_hidden(&std::env::args().collect::<Vec<_>>()) {
        for w in &mut context.config_mut().app.windows {
            w.visible = false;
        }
    }
    tauri::Builder::default()
        // En premier : relancer Carnet ramène la fenêtre déjà ouverte au lieu d'en créer une seconde.
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !background::starts_hidden(&args) {
                background::show_window(app);
            }
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![background::HIDDEN_ARG]),
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            let state = Arc::new(AppState::new(app_config::config_path(dir)));
            state::spawn_scheduler(state.clone(), app.handle().clone());
            state::spawn_auto_lock(state.clone(), app.handle().clone());
            app.manage(state);
            // Restes d'une fermeture brutale.
            code::clear_browser_copies();
            background::spawn_tick(app.handle().clone());
            Ok(())
        })
        .register_uri_scheme_protocol("carnet", |ctx, request| {
            let state = ctx.app_handle().state::<Arc<AppState>>();
            serve_file(&state, request.uri().path())
        })
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::vault_create,
            commands::vault_open,
            commands::vault_close,
            commands::vault_forget,
            commands::vault_is_valid,
            commands::vault_rename,
            commands::set_theme,
            commands::set_ask_on_start,
            commands::pages_list,
            commands::page_create,
            commands::page_rename,
            commands::page_set_icon,
            commands::page_set_favorite,
            commands::page_set_template,
            commands::db_create,
            commands::db_get,
            commands::db_add_property,
            commands::db_update_property,
            commands::db_delete_property,
            commands::db_move_property,
            commands::db_move_view,
            commands::db_add_view,
            commands::db_update_view,
            commands::db_delete_view,
            commands::db_add_row,
            commands::db_set_value,
            commands::db_set_values,
            commands::db_restore_property,
            commands::db_restore_view,
            commands::db_row_of,
            commands::db_dates,
            commands::db_date_columns,
            commands::page_set_cover,
            commands::page_backlinks,
            commands::page_links_all,
            commands::page_checkboxes,
            commands::page_checkbox_set,
            commands::page_unlinked_mentions,
            commands::page_link_mention,
            commands::file_info,
            commands::file_open,
            commands::markdown_export,
            commands::export_write,
            commands::zip_write,
            commands::xlsx_read,
            commands::text_file_read,
            commands::markdown_import,
            commands::markdown_export_vault,
            commands::code_export,
            commands::code_paths,
            commands::code_link_create,
            commands::code_link_choose,
            commands::code_link_check,
            commands::code_link_adopt,
            commands::code_link_show,
            commands::code_link_import,
            commands::code_open,
            commands::markdown_import_dir,
            commands::page_move,
            commands::page_reorder,
            commands::page_trash,
            commands::page_restore,
            commands::page_purge,
            commands::page_get_content,
            commands::page_save_content,
            commands::versions_list,
            commands::version_get,
            commands::version_restore,
            commands::page_duplicate,
            commands::page_from_template,
            commands::trash_list,
            commands::trash_empty,
            commands::trash_purge_older,
            commands::file_import_path,
            commands::file_import_bytes,
            commands::files_scan,
            commands::files_cleanup,
            commands::search,
            commands::backup_settings_set,
            commands::backup_now,
            commands::backup_list,
            commands::backup_protect,
            commands::backup_needs_password,
            commands::backup_restore,
            commands::backup_pages_open,
            commands::backup_page_content,
            commands::backup_page_restore,
            commands::backup_pages_close,
            commands::lock_enable,
            commands::lock_share,
            commands::lock_unlock,
            commands::lock_lock,
            commands::lock_change_password,
            commands::lock_disable,
            commands::lock_status,
            commands::lock_touch,
            commands::lock_hint,
            commands::locked_file_import,
            commands::locked_file_import_path,
            commands::security_settings_set,
            commands::ai_providers,
            commands::ai_provider_save,
            commands::ai_provider_delete,
            commands::ai_set_active,
            commands::ai_models,
            commands::ai_pages,
            commands::ai_run,
            commands::ai_cancel,
            commands::ai_chat_get,
            commands::ai_chat_set,
            commands::ai_chats_clear,
            commands::files_read_next,
            commands::tasks_list,
            commands::task_create,
            commands::task_update,
            commands::task_delete,
            commands::task_restore,
            commands::note_lock_status,
            commands::note_lock_set,
            commands::note_lock_unlock,
            commands::note_lock_remove,
            commands::task_notes_lock,
            commands::task_notes_read,
            commands::task_notes_write,
            commands::task_clear_done,
            commands::calendars_list,
            commands::calendar_create,
            commands::calendar_update,
            commands::calendar_delete,
            commands::event_get,
            commands::events_search,
            commands::event_create,
            commands::event_update,
            commands::event_delete,
            commands::event_restore,
            commands::event_skip_occurrence,
            commands::event_detach,
            commands::agenda_range,
            commands::ics_import,
            commands::web_fetch,
            commands::file_import_url,
            commands::clipper_start,
            commands::clipper_stop,
            commands::clipper_status,
            commands::spell_check,
            commands::spell_suggest,
            commands::spell_word_add,
            commands::spell_word_remove,
            commands::ics_subscribe,
            commands::ics_refresh,
            commands::ics_export,
            commands::categories_list,
            commands::category_create,
            commands::category_update,
            commands::category_delete,
            commands::classics_add,
            commands::item_categories_set,
            commands::categories_assignments,
            commands::page_properties_list,
            commands::page_property_create,
            commands::page_property_update,
            commands::page_property_push,
            commands::page_property_delete,
            commands::page_property_values,
            commands::page_property_set,
            background::tray_set,
            background::window_hide,
            background::app_quit,
            background::capture_show,
            background::capture_hide,
            background::autostart_get,
            background::autostart_set,
            update::update_check,
        ])
        .build(context)
        .expect("erreur au démarrage de Carnet")
        .run(|app, event| match event {
            tauri::RunEvent::Exit => {
                let state = app.state::<Arc<AppState>>();
                commands::on_exit(&state);
            }
            // La fenêtre de capture, cachée, ne doit pas garder Carnet ouvert après la fermeture de la principale.
            tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } if label == "main" => app.exit(0),
            // Clic sur l'icône du Dock alors que la fenêtre est cachée.
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { has_visible_windows: false, .. } => background::show_window(app),
            _ => {}
        });
}
