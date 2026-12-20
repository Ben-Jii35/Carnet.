//! Exécution d'une synchro depuis l'application : le coffre n'est verrouillé que pendant
//! la lecture des différences et le rejeu, jamais pendant les échanges réseau.

use super::engine::{self, SyncReport};
use crate::error::{AppError, Result};
use crate::state::AppState;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// Une seule synchro à la fois (minuterie et bouton « Synchroniser »).
static RUNNING: Mutex<()> = Mutex::new(());

pub fn config_dir(state: &AppState) -> PathBuf {
    state.config_path.parent().map(|p| p.to_path_buf()).unwrap_or_default()
}

pub fn vault_id(state: &AppState) -> Result<String> {
    state.with_vault(|v| Ok(v.config.id.clone()))
}

pub fn run(state: &AppState) -> Result<SyncReport> {
    let _guard = RUNNING.lock().map_err(|_| AppError::Invalid("verrou de synchro".into()))?;
    let dir = config_dir(state);
    let id = vault_id(state)?;
    let res = run_inner(state, &dir, &id);
    super::record(&dir, &id, &res)?;
    res
}

fn run_inner(state: &AppState, dir: &std::path::Path, id: &str) -> Result<SyncReport> {
    let s = super::session(dir, id)?.ok_or_else(|| AppError::Invalid("La synchro n'est pas activée".into()))?;
    let same_vault = |v: &crate::vault::Vault| {
        if v.config.id == id { Ok(()) } else { Err(AppError::Invalid("Le coffre a changé pendant la synchro".into())) }
    };
    let out = state.with_vault(|v| {
        same_vault(v)?;
        engine::collect(v, &s.local)
    })?;
    let t = s.transport.as_ref();
    let sent = engine::push(t, &s.key, &s.local, out)?;
    let batches = engine::fetch(t, &s.key, &s.local)?;
    let devs = engine::devices(t, &s.key, &s.space)?;
    engine::remember_devices(&s.local, &devs)?;
    let applied = state.with_vault(|v| {
        same_vault(v)?;
        engine::apply(v, &s.local, &batches)
    })?;
    let files = state.with_vault(|v| engine::fetch_missing_blobs(t, &s.key, &s.space, v))?;
    engine::announce(t, &s.key, &s.local, &s.cfg.device_name)?;
    Ok(SyncReport {
        sent,
        received: applied.applied,
        conflicts: applied.conflicts,
        files,
        pages: applied.pages,
        at: crate::util::now_ms(),
    })
}

/// Synchro automatique selon l'intervalle choisi ; prévient l'interface (`sync-done`).
pub fn spawn(state: Arc<AppState>, app: tauri::AppHandle) {
    use tauri::Emitter;
    std::thread::Builder::new()
        .name("carnet-sync".into())
        .spawn(move || loop {
            std::thread::sleep(Duration::from_secs(20));
            let Ok(id) = vault_id(&state) else { continue };
            let c = super::load(&config_dir(&state), &id);
            if !c.enabled || c.interval_minutes == 0 {
                continue;
            }
            let due = c.last_attempt.is_none_or(|t| crate::util::now_ms() - t >= (c.interval_minutes * 60_000) as i64);
            if !due {
                continue;
            }
            match run(&state) {
                Ok(r) => {
                    let _ = app.emit("sync-done", r);
                }
                Err(e) => {
                    log::warn!("Synchro échouée : {e}");
                    let _ = app.emit("sync-error", e.to_string());
                }
            }
        })
        .expect("thread de synchro");
}
