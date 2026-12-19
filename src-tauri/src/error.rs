use serde::{Serialize, Serializer};

/// Erreur unique remontée au front (sérialisée en message lisible).
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Erreur de base de données : {0}")]
    Db(#[from] rusqlite::Error),
    #[error("Erreur d'entrée/sortie : {0}")]
    Io(#[from] std::io::Error),
    #[error("Erreur JSON : {0}")]
    Json(#[from] serde_json::Error),
    #[error("Erreur d'archive : {0}")]
    Zip(#[from] zip::result::ZipError),
    #[error("Aucun coffre n'est ouvert")]
    NoVault,
    #[error("Introuvable : {0}")]
    NotFound(String),
    #[error("{0}")]
    Invalid(String),
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, AppError>;
