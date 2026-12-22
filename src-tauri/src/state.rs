//! État partagé de l'application et planificateur de sauvegardes.

use crate::app_config::AppConfig;
use crate::backup;
use crate::error::{AppError, Result};
use crate::vault::Vault;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub struct AppState {
    pub vault: Mutex<Option<Vault>>,
    pub config: Mutex<AppConfig>,
    pub config_path: PathBuf,
    /// Date de la dernière sauvegarde (ms epoch). Horloge réelle et non `Instant`, qui
    /// s'arrête pendant la veille. `None` : pas encore lue sur le disque.
    pub last_backup: Mutex<Option<i64>>,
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

/// Vrai si l'intervalle est écoulé, sans sauvegarde connue, ou si l'horloge a reculé.
fn is_due(last: Option<i64>, now: i64, interval_minutes: u64) -> bool {
    let interval_ms = i64::try_from(interval_minutes).unwrap_or(i64::MAX).saturating_mul(60_000);
    last.is_none_or(|t| now < t || now - t >= interval_ms)
}

/// Sauvegarde si elle est activée et que l'intervalle est écoulé. Renvoie vrai si faite.
pub fn backup_if_due(state: &AppState) -> Result<bool> {
    let mut last = state.last_backup.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
    state.with_vault(|v| {
        let s = &v.config.settings.backup;
        if !s.enabled || s.interval_minutes == 0 {
            return Ok(false);
        }
        if last.is_none() {
            // Premier passage : on se base sur la sauvegarde la plus récente sur disque.
            *last = backup::list(v)?.first().map(|b| b.created_at);
        }
        let now = crate::util::now_ms();
        let due = is_due(*last, now, s.interval_minutes);
        if due {
            backup::create(v)?;
            *last = Some(now);
        }
        Ok(due)
    })
}

/// Sauvegarde « à la fermeture », quand la fenêtre se ferme puis quand Carnet quitte.
/// Renvoie faux si le réglage est coupé ou si rien n'a changé depuis la précédente :
/// fermer et rouvrir la fenêtre ne doit pas chasser les anciennes sauvegardes.
pub fn backup_on_close(state: &AppState) -> Result<bool> {
    let mut last = state.last_backup.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
    let done = state.with_vault(|v| {
        let s = &v.config.settings.backup;
        let changes = v.conn.total_changes();
        if !s.enabled || !s.on_close || v.closed_at == Some(changes) {
            return Ok(false);
        }
        backup::create(v)?;
        v.closed_at = Some(changes);
        Ok(true)
    });
    match done {
        Ok(true) => *last = Some(crate::util::now_ms()),
        Err(AppError::NoVault) => return Ok(false),
        _ => {}
    }
    done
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

#[cfg(test)]
mod tests {
    use super::is_due;

    const DAY: i64 = 24 * 60 * 60_000;
    const WEEK: u64 = 7 * 24 * 60;
    const MONTH: u64 = 30 * 24 * 60;

    #[test]
    fn weekly_and_monthly_backups_follow_the_last_one() {
        let now = 100 * DAY;
        assert!(is_due(None, now, WEEK));
        assert!(!is_due(Some(now - 6 * DAY), now, WEEK));
        assert!(is_due(Some(now - 7 * DAY), now, WEEK));
        assert!(!is_due(Some(now - 29 * DAY), now, MONTH));
        assert!(is_due(Some(now - 30 * DAY), now, MONTH));
        assert!(is_due(Some(now + DAY), now, MONTH));
    }
}
