//! État partagé de l'application et planificateur de sauvegardes.

use crate::app_config::{AppConfig, BackupFailure};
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
    /// Sauvegarde ouverte pour y récupérer une page. À verrouiller après `vault`.
    pub open_backup: Mutex<Option<crate::backup_pages::OpenBackup>>,
    /// Requêtes d'IA en cours, annulables.
    pub ai_runs: Mutex<std::collections::HashMap<String, tokio::sync::oneshot::Sender<()>>>,
    /// Serveur local qui reçoit les pages de l'extension web clipper.
    pub clip_server: crate::clipper::ClipServer,
    /// Dossier de code affiché dans l'aperçu (page, date de modification, contenu) : une page web
    /// demande ses fichiers un par un. Jamais une page verrouillée.
    pub code_preview: Mutex<Option<(String, i64, Arc<crate::pages::PageContent>)>>,
    /// Dossiers de l'ordinateur ouverts dans une page, tels que l'interface les a reçus.
    pub code_links: Mutex<std::collections::HashMap<String, crate::code_link::Link>>,
}

impl AppState {
    pub fn new(config_path: PathBuf) -> Self {
        let config = AppConfig::load(&config_path);
        Self {
            vault: Mutex::new(None),
            config: Mutex::new(config),
            config_path,
            last_backup: Mutex::new(None),
            open_backup: Mutex::new(None),
            ai_runs: Mutex::new(Default::default()),
            clip_server: Default::default(),
            code_preview: Mutex::new(None),
            code_links: Mutex::new(Default::default()),
        }
    }

    /// Exécute `f` avec le coffre ouvert.
    pub fn with_vault<T>(&self, f: impl FnOnce(&mut Vault) -> Result<T>) -> Result<T> {
        let mut guard = self.vault.lock().map_err(|_| AppError::Invalid("verrou empoisonné".into()))?;
        let v = guard.as_mut().ok_or(AppError::NoVault)?;
        f(v)
    }

    /// Dossier de cet ordinateur relié à la page, s'il y en a un.
    pub fn linked_folder(&self, page_id: &str) -> Option<PathBuf> {
        self.config.lock().ok()?.linked_folders.get(page_id).map(PathBuf::from)
    }

    /// Exécute `f` sur le dossier relié à la page. `None` : la page n'en a pas, ou il n'est pas là.
    pub fn with_link<T>(&self, page_id: &str, f: impl FnOnce(&mut crate::code_link::Link) -> Result<T>) -> Result<Option<T>> {
        let Some(root) = self.linked_folder(page_id).and_then(|p| crate::code_link::check_root(&p).ok()) else { return Ok(None) };
        let mut links = self.code_links.lock().map_err(|_| AppError::Invalid("verrou empoisonné".into()))?;
        let link = links.entry(page_id.to_string()).or_insert_with(|| crate::code_link::Link::open(root.clone()));
        if link.root() != root {
            *link = crate::code_link::Link::open(root);
        }
        f(link).map(Some)
    }

    pub fn save_config(&self) -> Result<()> {
        let c = self.config.lock().map_err(|_| AppError::Invalid("verrou empoisonné".into()))?;
        c.save(&self.config_path)
    }
}

/// Note le résultat d'une sauvegarde du coffre `path`. Renvoie vrai si l'état a changé
/// (premier échec, autre message ou retour à la normale) : l'interface est alors prévenue.
pub fn note_backup(state: &AppState, path: &str, error: Option<String>) -> bool {
    let Ok(mut c) = state.config.lock() else { return false };
    let known = c.backup_failure.as_ref().filter(|f| f.vault_path == path).map(|f| f.message.clone());
    if known == error {
        return false;
    }
    c.backup_failure =
        error.map(|message| BackupFailure { vault_path: path.into(), message, at: crate::util::now_ms() });
    drop(c);
    if let Err(e) = state.save_config() {
        log::error!("État des sauvegardes non enregistré : {e}");
    }
    true
}

/// Envoie à l'interface l'échec en cours, ou `null` quand tout va bien.
pub fn emit_backup(state: &AppState, app: &tauri::AppHandle) {
    use tauri::Emitter;
    let failure = state.config.lock().ok().and_then(|c| c.backup_failure.clone());
    let _ = app.emit("backup-status", failure);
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
/// Rien n'est fait si le réglage est coupé ou si rien n'a changé depuis la précédente :
/// fermer et rouvrir la fenêtre ne doit pas chasser les anciennes sauvegardes.
/// Renvoie vrai si l'interface doit être prévenue (premier échec ou retour à la normale).
pub fn backup_on_close(state: &AppState) -> Result<bool> {
    let mut last = state.last_backup.lock().map_err(|_| AppError::Invalid("verrou".into()))?;
    let done = state.with_vault(|v| {
        let s = &v.config.settings.backup;
        let changes = v.conn.total_changes();
        if !s.enabled || !s.on_close || v.closed_at == Some(changes) {
            return Ok(None);
        }
        let error = backup::create(v).err().map(|e| e.to_string());
        if error.is_none() {
            v.closed_at = Some(changes);
        }
        Ok(Some((v.info().path, error)))
    });
    let (path, error) = match done {
        Ok(Some(r)) => r,
        Ok(None) | Err(AppError::NoVault) => return Ok(false),
        Err(e) => return Err(e),
    };
    if error.is_none() {
        *last = Some(crate::util::now_ms());
    }
    Ok(note_backup(state, &path, error))
}

/// Thread de fond qui vérifie chaque minute si une sauvegarde est due.
pub fn spawn_scheduler(state: Arc<AppState>, app: tauri::AppHandle) {
    std::thread::Builder::new()
        .name("carnet-backup".into())
        .spawn(move || loop {
            std::thread::sleep(Duration::from_secs(60));
            let Ok(path) = state.with_vault(|v| Ok(v.info().path)) else { continue };
            let changed = match backup_if_due(&state) {
                Ok(true) => {
                    log::info!("Sauvegarde automatique effectuée");
                    note_backup(&state, &path, None)
                }
                Ok(false) | Err(AppError::NoVault) => false,
                // Nouvel essai à la minute suivante : la date de dernière sauvegarde n'a pas bougé.
                Err(e) => {
                    log::error!("Sauvegarde automatique échouée : {e}");
                    note_backup(&state, &path, Some(e.to_string()))
                }
            };
            if changed {
                emit_backup(&state, &app);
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
