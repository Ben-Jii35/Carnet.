//! Commandes Tauri de la synchro expérimentale.

use super::engine::{DeviceInfo, SpaceMeta, SyncReport};
use super::runner::{config_dir, vault_id};
use super::transport::TransportConfig;
use super::SyncStatus;
use crate::error::{AppError, Result};
use crate::state::AppState;
use std::sync::Arc;
use tauri::State;

type St<'a> = State<'a, Arc<AppState>>;

/// Lance un travail bloquant (réseau, Argon2) hors du fil de l'interface.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| AppError::Invalid(format!("Tâche interrompue : {e}")))?
}

#[tauri::command]
pub fn sync_status(state: St) -> Result<SyncStatus> {
    super::status(&config_dir(&state), &vault_id(&state)?)
}

#[tauri::command]
pub async fn sync_probe(transport: TransportConfig) -> Result<Vec<SpaceMeta>> {
    blocking(move || super::probe(&transport)).await
}

#[tauri::command]
pub async fn sync_setup(
    state: St<'_>,
    transport: TransportConfig,
    passphrase: String,
    join: Option<String>,
    device_name: Option<String>,
) -> Result<SyncStatus> {
    let dir = config_dir(&state);
    let (id, name) = state.with_vault(|v| Ok((v.config.id.clone(), v.config.name.clone())))?;
    blocking(move || super::setup(&dir, &id, &name, transport, &passphrase, join, device_name)).await
}

#[tauri::command]
pub fn sync_disable(state: St) -> Result<()> {
    super::disable(&config_dir(&state), &vault_id(&state)?)
}

#[tauri::command]
pub fn sync_options(state: St, interval_minutes: Option<u64>, device_name: Option<String>) -> Result<SyncStatus> {
    super::set_options(&config_dir(&state), &vault_id(&state)?, interval_minutes, device_name)
}

#[tauri::command]
pub async fn sync_now(state: St<'_>) -> Result<SyncReport> {
    let s: Arc<AppState> = state.inner().clone();
    blocking(move || super::runner::run(&s)).await
}

#[tauri::command]
pub async fn sync_devices(state: St<'_>) -> Result<Vec<DeviceInfo>> {
    let dir = config_dir(&state);
    let id = vault_id(&state)?;
    blocking(move || super::devices(&dir, &id)).await
}

#[tauri::command]
pub fn sync_clear_conflicts(state: St) -> Result<()> {
    super::clear_conflicts(&config_dir(&state), &vault_id(&state)?)
}

/// Dossier où l'app mobile range son coffre (créé au besoin).
#[tauri::command]
pub fn mobile_vault_parent(app: tauri::AppHandle) -> Result<String> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().map_err(|e| AppError::Invalid(format!("Dossier de l'application : {e}")))?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir.to_string_lossy().into_owned())
}
