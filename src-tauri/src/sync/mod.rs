//! Synchro intégrée — **expérimentale**, désactivée par défaut.
//!
//! Tout le code vit dans ce dossier, et ses réglages hors du coffre
//! (`<config>/sync/<coffre>.json` et `.db`) : supprimer la fonction revient à retirer ce
//! module, ses commandes et le dossier `src/experimental` du front. Rien n'est écrit dans
//! `vault.db` en dehors du rejeu des modifications.

pub mod commands;
pub mod engine;
pub mod rows;
pub mod runner;
pub mod transport;

use crate::crypto::{Key, DEFAULT_KDF};
use crate::error::Result;
use engine::{DeviceInfo, Local, SyncReport};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use transport::TransportConfig;

/// Réglage de synchro d'un coffre, propre à cet appareil.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SyncConfig {
    pub enabled: bool,
    pub device_id: String,
    pub device_name: String,
    pub space_id: Option<String>,
    pub transport: Option<TransportConfig>,
    /// Clé dérivée de la phrase secrète (hex). La phrase elle-même n'est jamais gardée.
    pub key: Option<String>,
    /// Synchro automatique toutes les N minutes (0 = à la main seulement).
    pub interval_minutes: u64,
    pub last_sync: Option<i64>,
    /// Dernière tentative, réussie ou non (rythme de la synchro automatique).
    pub last_attempt: Option<i64>,
    pub last_error: Option<String>,
}

/// Vue envoyée au front (sans la clé ni le mot de passe WebDAV).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    pub enabled: bool,
    pub device_id: String,
    pub device_name: String,
    pub space_id: Option<String>,
    pub transport: Option<TransportView>,
    pub interval_minutes: u64,
    pub last_sync: Option<i64>,
    pub last_error: Option<String>,
    pub conflicts: Vec<engine::Conflict>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum TransportView {
    Folder { path: String },
    Webdav { url: String, username: String },
}

pub fn dir(config_dir: &Path) -> PathBuf {
    config_dir.join("sync")
}

fn paths(config_dir: &Path, vault_id: &str) -> (PathBuf, PathBuf) {
    let d = dir(config_dir);
    (d.join(format!("{vault_id}.json")), d.join(format!("{vault_id}.db")))
}

pub fn load(config_dir: &Path, vault_id: &str) -> SyncConfig {
    let (p, _) = paths(config_dir, vault_id);
    let mut c: SyncConfig = std::fs::read_to_string(p).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
    if c.device_id.is_empty() {
        c.device_id = uuid::Uuid::new_v4().simple().to_string();
    }
    if c.device_name.is_empty() {
        c.device_name = default_device_name();
    }
    c
}

pub fn save(config_dir: &Path, vault_id: &str, c: &SyncConfig) -> Result<()> {
    let (p, _) = paths(config_dir, vault_id);
    std::fs::create_dir_all(p.parent().expect("parent"))?;
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_string_pretty(c)?)?;
    std::fs::rename(tmp, p)?;
    Ok(())
}

fn default_device_name() -> String {
    if cfg!(target_os = "android") {
        return "Téléphone Android".into();
    }
    std::env::var("HOSTNAME")
        .or_else(|_| std::env::var("COMPUTERNAME"))
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Ordinateur".into())
}

pub fn status(config_dir: &Path, vault_id: &str) -> Result<SyncStatus> {
    let c = load(config_dir, vault_id);
    let conflicts = match &c.space_id {
        Some(space) => open_local(config_dir, vault_id, &c, space)?.conflicts(20)?,
        None => Vec::new(),
    };
    Ok(SyncStatus {
        enabled: c.enabled,
        device_id: c.device_id,
        device_name: c.device_name,
        space_id: c.space_id,
        transport: c.transport.map(|t| match t {
            TransportConfig::Folder { path } => TransportView::Folder { path },
            TransportConfig::Webdav { url, username, .. } => TransportView::Webdav { url, username },
        }),
        interval_minutes: c.interval_minutes,
        last_sync: c.last_sync,
        last_error: c.last_error,
        conflicts,
    })
}

fn open_local(config_dir: &Path, vault_id: &str, c: &SyncConfig, space: &str) -> Result<Local> {
    let (_, db) = paths(config_dir, vault_id);
    Local::open(&db, &c.device_id, space)
}

/// Liste les espaces trouvés à cet emplacement.
pub fn probe(t: &TransportConfig) -> Result<Vec<engine::SpaceMeta>> {
    engine::list_spaces(transport::open(t)?.as_ref())
}

/// Active la synchro : crée l'espace (`join` = faux) ou rejoint un espace existant.
pub fn setup(
    config_dir: &Path,
    vault_id: &str,
    vault_name: &str,
    t: TransportConfig,
    passphrase: &str,
    join: Option<String>,
    device_name: Option<String>,
) -> Result<SyncStatus> {
    let tr = transport::open(&t)?;
    let (space, key) = match join {
        Some(id) => {
            let k = engine::join_space(tr.as_ref(), &id, passphrase)?;
            (id, k)
        }
        None => {
            let id = vault_id.to_string();
            let k = engine::create_space(tr.as_ref(), &id, vault_name, passphrase, DEFAULT_KDF)?;
            (id, k)
        }
    };
    let mut c = load(config_dir, vault_id);
    if let Some(n) = device_name.filter(|n| !n.trim().is_empty()) {
        c.device_name = n.trim().into();
    }
    c.enabled = true;
    c.space_id = Some(space);
    c.transport = Some(t);
    c.key = Some(hex::encode(key.bytes()));
    if c.interval_minutes == 0 {
        c.interval_minutes = 5;
    }
    c.last_error = None;
    save(config_dir, vault_id, &c)?;
    status(config_dir, vault_id)
}

/// Coupe la synchro sur cet appareil et oublie son état (le stockage partagé n'est pas touché).
pub fn disable(config_dir: &Path, vault_id: &str) -> Result<()> {
    let (p, db) = paths(config_dir, vault_id);
    for f in [p, db.clone(), db.with_extension("db-wal"), db.with_extension("db-shm")] {
        let _ = std::fs::remove_file(f);
    }
    Ok(())
}

pub fn set_options(config_dir: &Path, vault_id: &str, interval_minutes: Option<u64>, device_name: Option<String>) -> Result<SyncStatus> {
    let mut c = load(config_dir, vault_id);
    if let Some(i) = interval_minutes {
        c.interval_minutes = i.min(24 * 60);
    }
    if let Some(n) = device_name.filter(|n| !n.trim().is_empty()) {
        c.device_name = n.trim().chars().take(60).collect();
    }
    save(config_dir, vault_id, &c)?;
    status(config_dir, vault_id)
}

/// Tout ce qu'il faut pour synchroniser sans tenir le verrou du coffre.
pub struct Session {
    pub cfg: SyncConfig,
    pub local: Local,
    pub transport: Box<dyn transport::Transport>,
    pub key: Key,
    pub space: String,
}

pub fn session(config_dir: &Path, vault_id: &str) -> Result<Option<Session>> {
    let cfg = load(config_dir, vault_id);
    if !cfg.enabled {
        return Ok(None);
    }
    let (Some(space), Some(t), Some(k)) = (cfg.space_id.clone(), cfg.transport.clone(), cfg.key.clone()) else {
        return Ok(None);
    };
    let key = engine::key_from_hex(&k)?;
    let local = open_local(config_dir, vault_id, &cfg, &space)?;
    let transport = transport::open(&t)?;
    Ok(Some(Session { cfg, local, transport, key, space }))
}

/// Note le résultat d'une synchro dans le réglage.
pub fn record(config_dir: &Path, vault_id: &str, res: &Result<SyncReport>) -> Result<()> {
    let mut c = load(config_dir, vault_id);
    c.last_attempt = Some(crate::util::now_ms());
    match res {
        Ok(r) => {
            c.last_sync = Some(r.at);
            c.last_error = None;
        }
        Err(e) => c.last_error = Some(e.to_string()),
    }
    save(config_dir, vault_id, &c)
}

pub fn devices(config_dir: &Path, vault_id: &str) -> Result<Vec<DeviceInfo>> {
    let Some(s) = session(config_dir, vault_id)? else { return Ok(Vec::new()) };
    engine::devices(s.transport.as_ref(), &s.key, &s.space)
}

pub fn clear_conflicts(config_dir: &Path, vault_id: &str) -> Result<()> {
    if let Some(s) = session(config_dir, vault_id)? {
        s.local.clear_conflicts()?;
    }
    Ok(())
}
