//! Le coffre : un dossier autonome contenant `vault.db`, `vault.json`, `files/` et `backups/`.

use crate::db;
use crate::error::{AppError, Result};
use crate::util::{new_id, now_ms};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const DB_FILE: &str = "vault.db";
pub const CONFIG_FILE: &str = "vault.json";
/// Fichier tenu verrouillé tant que le coffre est ouvert.
pub const LOCK_FILE: &str = ".carnet.lock";
pub const FILES_DIR: &str = "files";
pub const BACKUPS_DIR: &str = "backups";
/// Sous-dossiers de `files/`, un par catégorie de fichier.
pub const FILE_CATEGORIES: &[&str] = &["images", "documents", "drawings", "attachments"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct BackupSettings {
    pub enabled: bool,
    /// Intervalle entre deux sauvegardes automatiques, en minutes (0 = jamais sur minuterie).
    pub interval_minutes: u64,
    pub on_close: bool,
    /// Dossier de destination ; `None` = `<coffre>/backups`.
    pub directory: Option<String>,
    /// Nombre de sauvegardes conservées (rotation).
    pub keep: usize,
}

impl Default for BackupSettings {
    fn default() -> Self {
        Self { enabled: true, interval_minutes: 60, on_close: true, directory: None, keep: 10 }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct VaultSettings {
    pub backup: BackupSettings,
    pub security: SecuritySettings,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SecuritySettings {
    /// Reverrouillage automatique des pages après ce délai d'inactivité (0 = jamais).
    pub auto_lock_minutes: u64,
}

impl Default for SecuritySettings {
    fn default() -> Self {
        Self { auto_lock_minutes: 10 }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VaultConfig {
    pub id: String,
    pub name: String,
    pub schema_version: i64,
    pub created_at: i64,
    #[serde(default)]
    pub settings: VaultSettings,
    /// Catégories et propriétés classiques déjà proposées : elles ne reviennent pas si on les supprime.
    #[serde(default)]
    pub classics_added: bool,
    /// Mot de passe des sauvegardes ; absent = archives lisibles par tous.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backup_lock: Option<crate::backup_lock::Protection>,
}

pub struct Vault {
    pub root: PathBuf,
    pub config: VaultConfig,
    pub conn: Connection,
    /// Clés des pages verrouillées ouvertes pendant la session (jamais écrites sur le disque).
    pub keys: crate::locked::KeyRing,
    /// Nombre de changements en base lors de la dernière sauvegarde « à la fermeture ».
    pub closed_at: Option<u64>,
    /// Verrou exclusif du coffre, rendu par le système à la fermeture (même après un plantage).
    /// Déclaré après `conn` : la base se ferme avant que le verrou soit rendu.
    _lock: Option<fs::File>,
}

/// Réserve le coffre pour cette instance. Deux Carnet sur la même base s'écraseraient l'un l'autre.
/// `None` si le disque ne gère pas les verrous (certains partages réseau) : on ouvre quand même.
fn acquire_lock(root: &Path) -> Result<Option<fs::File>> {
    let Ok(f) = fs::OpenOptions::new().create(true).truncate(false).write(true).open(root.join(LOCK_FILE)) else {
        return Ok(None);
    };
    match f.try_lock() {
        Ok(()) => Ok(Some(f)),
        Err(fs::TryLockError::WouldBlock) => {
            Err(AppError::Invalid("Ce coffre est déjà ouvert dans une autre fenêtre de Carnet".into()))
        }
        Err(fs::TryLockError::Error(e)) => {
            log::warn!("Verrou du coffre indisponible : {e}");
            Ok(None)
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultInfo {
    pub id: String,
    pub name: String,
    pub path: String,
    pub settings: VaultSettings,
    /// Les nouvelles sauvegardes demandent un mot de passe pour être restaurées ailleurs.
    pub backup_protected: bool,
}

/// Nettoie un nom de coffre pour en faire un nom de dossier sûr sur Linux et Windows.
pub fn sanitize_dir_name(name: &str) -> String {
    let cleaned: String = name
        .trim()
        .chars()
        .map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { '_' } else { c })
        .collect();
    let cleaned = cleaned.trim_end_matches(['.', ' ']).to_string();
    if cleaned.is_empty() { "Coffre".into() } else { cleaned }
}

pub fn is_vault(path: &Path) -> bool {
    path.join(CONFIG_FILE).is_file() && path.join(DB_FILE).is_file()
}

impl Vault {
    /// Crée un coffre `<parent>/<nom>` et sa structure de dossiers.
    pub fn create(parent: &Path, name: &str) -> Result<Vault> {
        let name = name.trim();
        if name.is_empty() {
            return Err(AppError::Invalid("Le nom du coffre est vide".into()));
        }
        if !parent.is_dir() {
            return Err(AppError::Invalid(format!("Le dossier {} n'existe pas", parent.display())));
        }
        let root = parent.join(sanitize_dir_name(name));
        if root.exists() && fs::read_dir(&root)?.next().is_some() {
            return Err(AppError::Invalid(format!(
                "Le dossier {} existe déjà et n'est pas vide",
                root.display()
            )));
        }
        fs::create_dir_all(&root)?;
        for cat in FILE_CATEGORIES {
            fs::create_dir_all(root.join(FILES_DIR).join(cat))?;
        }
        fs::create_dir_all(root.join(BACKUPS_DIR))?;

        let lock = acquire_lock(&root)?;
        let conn = db::open(&root.join(DB_FILE))?;
        let config = VaultConfig {
            id: new_id(),
            name: name.to_string(),
            schema_version: db::schema_version(&conn)?,
            created_at: now_ms(),
            settings: VaultSettings::default(),
            classics_added: false,
            backup_lock: None,
        };
        let vault = Vault { root, config, conn, keys: Default::default(), closed_at: None, _lock: lock };
        vault.save_config()?;
        Ok(vault)
    }

    /// Ouvre un coffre existant et applique les migrations éventuelles.
    pub fn open(root: &Path) -> Result<Vault> {
        if !is_vault(root) {
            return Err(AppError::Invalid(format!(
                "{} n'est pas un coffre Carnet (vault.json ou vault.db manquant)",
                root.display()
            )));
        }
        let lock = acquire_lock(root)?;
        let raw = fs::read_to_string(root.join(CONFIG_FILE))?;
        let mut config: VaultConfig = serde_json::from_str(&raw)?;
        let conn = db::open(&root.join(DB_FILE))?;
        // Dossiers recréés s'ils ont été supprimés à la main.
        for cat in FILE_CATEGORIES {
            fs::create_dir_all(root.join(FILES_DIR).join(cat))?;
        }
        let version = db::schema_version(&conn)?;
        let vault_changed = version != config.schema_version;
        config.schema_version = version;
        let vault = Vault { root: root.to_path_buf(), config, conn, keys: Default::default(), closed_at: None, _lock: lock };
        if vault_changed {
            vault.save_config()?;
        }
        Ok(vault)
    }

    /// Écrit `vault.json` de façon atomique (fichier temporaire puis renommage).
    pub fn save_config(&self) -> Result<()> {
        let tmp = self.root.join(".vault.json.tmp");
        fs::write(&tmp, serde_json::to_string_pretty(&self.config)?)?;
        fs::rename(&tmp, self.root.join(CONFIG_FILE))?;
        Ok(())
    }

    pub fn files_dir(&self) -> PathBuf {
        self.root.join(FILES_DIR)
    }

    pub fn backup_dir(&self) -> PathBuf {
        match &self.config.settings.backup.directory {
            Some(d) if !d.trim().is_empty() => PathBuf::from(d),
            _ => self.root.join(BACKUPS_DIR),
        }
    }

    pub fn info(&self) -> VaultInfo {
        VaultInfo {
            id: self.config.id.clone(),
            name: self.config.name.clone(),
            path: self.root.to_string_lossy().into_owned(),
            settings: self.config.settings.clone(),
            backup_protected: self.config.backup_lock.is_some(),
        }
    }
}
