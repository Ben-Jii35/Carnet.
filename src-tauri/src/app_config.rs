//! Configuration de l'application (hors coffre) : coffres connus, dernier ouvert, thème.
//! Stockée dans le dossier de configuration de l'OS.

use crate::error::Result;
use crate::util::now_ms;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct KnownVault {
    pub path: String,
    pub name: String,
    pub last_opened: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppConfig {
    pub vaults: Vec<KnownVault>,
    pub last_vault: Option<String>,
    /// "system" | "light" | "dark"
    pub theme: Option<String>,
    /// Au démarrage, montrer le choix du coffre au lieu de rouvrir le dernier.
    pub ask_on_start: bool,
    /// Fournisseurs d'IA (sans les clés, rangées dans le trousseau du système).
    pub ai: crate::ai::AiConfig,
    /// Dictionnaire personnel du correcteur, commun à tous les coffres.
    pub spell_words: Vec<String>,
    pub backup_failure: Option<BackupFailure>,
    /// Dossiers de cet ordinateur reliés à une page (page → emplacement). Jamais dans le coffre.
    pub linked_folders: std::collections::BTreeMap<String, String>,
}

/// Dernière sauvegarde automatique manquée, gardée jusqu'à la prochaine réussie : un échec
/// à la fermeture se voit ainsi au lancement suivant.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupFailure {
    pub vault_path: String,
    pub message: String,
    pub at: i64,
}

impl AppConfig {
    pub fn load(path: &Path) -> AppConfig {
        fs::read_to_string(path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, path: &Path) -> Result<()> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, serde_json::to_string_pretty(self)?)?;
        fs::rename(tmp, path)?;
        Ok(())
    }

    /// Ajoute ou met à jour un coffre et en fait le dernier ouvert.
    pub fn touch(&mut self, path: &str, name: &str) {
        self.vaults.retain(|v| v.path != path);
        self.vaults.insert(0, KnownVault { path: path.into(), name: name.into(), last_opened: now_ms() });
        self.last_vault = Some(path.into());
    }

    pub fn forget(&mut self, path: &str) {
        self.vaults.retain(|v| v.path != path);
        if self.last_vault.as_deref() == Some(path) {
            self.last_vault = None;
        }
    }
}

pub fn config_path(config_dir: PathBuf) -> PathBuf {
    config_dir.join("config.json")
}
