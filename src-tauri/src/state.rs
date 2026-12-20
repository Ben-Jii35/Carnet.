//! État partagé de l'application et planificateur de sauvegardes.

use crate::app_config::AppConfig;
use crate::backup;
use crate::error::{AppError, Result};
use crate::vault::Vault;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub struct AppState {
    pub vault: Mutex<Option<Vault>>,
    pub config: Mutex<AppConfig>,
    pub config_path: PathBuf,
    /// Moment de la dernière sauvegarde automatique (ou de l'ouverture du coffre).
    pub last_backup: Mutex<Option<Instant>>,
    /// Requêtes d'IA en cours, annulables.
    pub ai_runs: Mutex<std::collections::HashMap<String, tokio::sync::oneshot::Sender<()>>>,
    /// Serveur local qui reçoit les pages de l'extension web clipper.
    pub clip_server: crate::clipper::ClipServer,
}

impl AppState {
    pub fn new(config_path: PathBuf) -> Self {
        let config = AppConfig::load(&config_path);
        Self {
            vault: Mutex::new(None),
            config: Mutex::new(config),
            config_path,
            last_backup: Mutex::new(None),
            ai_runs: Mutex::new(Default::default()),
            clip_server: Default::default(),
        }
    }

    /// Exécute `f` avec le coffre ouvert.
    pub fn with_vault<T>(&self, f: impl FnOnce(&mut Vault) -> Result<T>) -> Result<T> {
        let mut guard = self.vault.lock().map_err(|_| AppError::Invalid("verrou empoisonné".into()))?;
        let v = guard.as_mut().ok_or(AppError::NoVault)?;
        f(v)
    }

    pub fn save_config(&self) -> Result<()> {
        let c = self.config.lock().map_err(|_| AppError::Invalid("verrou empoisonné".into()))?;
        c.save(&self.config_path)
    }
}

/// Sauvegarde si elle est activée et que l'intervalle est écoulé. Renvoie vrai si faite.
pub fn backup_if_due(state: &AppState) -> Result<bool> {
    let mut last = state.last_backup.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
    state.with_vault(|v| {
        let s = &v.config.settings.backup;
        if !s.enabled || s.interval_minutes == 0 {
            return Ok(false);
        }
        let interval = Duration::from_secs(s.interval_minutes * 60);
        let due = match *last {
            Some(t) => t.elapsed() >= interval,
            None => {
                // Premier passage : on se base sur la sauvegarde la plus récente sur disque.
                let newest = backup::list(v)?.first().map(|b| b.created_at);
                let age_ms = newest.map(|c| crate::util::now_ms() - c).unwrap_or(i64::MAX);
                age_ms >= interval.as_millis() as i64
            }
        };
        if due {
            backup::create(v)?;
            *last = Some(Instant::now());
        } else if last.is_none() {
            *last = Some(Instant::now());
        }
        Ok(due)
    })
}

/// Thread de fond qui vérifie chaque minute si une sauvegarde est due.
pub fn spawn_scheduler(state: Arc<AppState>) {
    std::thread::Builder::new()
        .name("carnet-backup".into())
        .spawn(move || loop {
            std::thread::sleep(Duration::from_secs(60));
            match backup_if_due(&state) {
                Ok(true) => log::info!("Sauvegarde automatique effectuée"),
                Ok(false) | Err(AppError::NoVault) => {}
                Err(e) => log::error!("Sauvegarde automatique échouée : {e}"),
            }
        })
        .expect("thread de sauvegarde");
}

/// Reverrouille les pages inactives et prévient l'interface (événement `pages-locked`).
pub fn spawn_auto_lock(state: Arc<AppState>, app: tauri::AppHandle) {
    use tauri::Emitter;
    std::thread::Builder::new()
        .name("carnet-auto-lock".into())
        .spawn(move || loop {
            std::thread::sleep(Duration::from_secs(15));
            let gone = state.with_vault(|v| {
                let m = v.config.settings.security.auto_lock_minutes;
                Ok(if m == 0 { Vec::new() } else { v.keys.expire(Duration::from_secs(m * 60)) })
            });
            if let Ok(ids) = gone {
                if !ids.is_empty() {
                    let _ = app.emit("pages-locked", ids);
                }
            }
        })
        .expect("thread de verrouillage");
}
