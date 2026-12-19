//! Carnet. — cœur Rust de l'application.

pub mod app_config;
pub mod backup;
pub mod commands;
pub mod databases;
pub mod db;
pub mod error;
pub mod files;
pub mod markdown;
pub mod pages;
pub mod search;
pub mod state;
pub mod trash;
pub mod util;
pub mod vault;

use state::AppState;
use std::sync::Arc;
use tauri::http::{Response, StatusCode};
use tauri::Manager;

/// Sert les fichiers du coffre ouvert : `carnet://localhost/<fileId>`
/// (`http://carnet.localhost/<fileId>` sous Windows).
fn serve_file(state: &AppState, path: &str) -> Response<Vec<u8>> {
    let id = path.trim_start_matches('/');
    let id = id.split(['?', '#']).next().unwrap_or("");
    let not_found = || Response::builder().status(StatusCode::NOT_FOUND).body(Vec::new()).unwrap();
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
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            let state = Arc::new(AppState::new(app_config::config_path(dir)));
            state::spawn_scheduler(state.clone());
            app.manage(state);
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
            commands::db_add_view,
            commands::db_update_view,
            commands::db_delete_view,
            commands::db_add_row,
            commands::db_set_value,
            commands::db_row_of,
            commands::page_set_cover,
            commands::page_backlinks,
            commands::file_info,
            commands::file_open,
            commands::markdown_export,
            commands::export_write,
            commands::markdown_import,
            commands::page_move,
            commands::page_trash,
            commands::page_restore,
            commands::page_purge,
            commands::page_get_content,
            commands::page_save_content,
            commands::trash_list,
            commands::trash_empty,
            commands::file_import_path,
            commands::file_import_bytes,
            commands::files_scan,
            commands::files_cleanup,
            commands::search,
            commands::backup_settings_set,
            commands::backup_now,
            commands::backup_list,
            commands::backup_restore,
        ])
        .build(tauri::generate_context!())
        .expect("erreur au démarrage de Carnet")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                let state = app.state::<Arc<AppState>>();
                commands::on_exit(&state);
            }
        });
}
