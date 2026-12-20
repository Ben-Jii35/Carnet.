//! Corbeille : pages supprimées et fichiers inutilisés.

use crate::error::Result;
use crate::files::{self, FileInfo};
use crate::pages::{self, PageMeta};
use crate::vault::Vault;
use rusqlite::Connection;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashContent {
    /// Pages mises à la corbeille directement (pas les sous-pages entraînées avec elles).
    pub pages: Vec<PageMeta>,
    /// Fichiers qui ne sont plus utilisés par aucune page (seront effacés du disque).
    pub files: Vec<FileInfo>,
}

pub fn list(conn: &Connection) -> Result<TrashContent> {
    let all = pages::list(conn)?;
    let trashed_ids: std::collections::HashSet<&str> =
        all.iter().filter(|p| p.trashed_at.is_some()).map(|p| p.id.as_str()).collect();
    let mut roots: Vec<PageMeta> = all
        .iter()
        .filter(|p| p.trashed_at.is_some())
        .filter(|p| p.parent_id.as_deref().map_or(true, |pid| !trashed_ids.contains(pid)))
        .cloned()
        .collect();
    roots.sort_by_key(|p| std::cmp::Reverse(p.trashed_at));
    Ok(TrashContent { pages: roots, files: files::list_orphans(conn)? })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmptyReport {
    pub pages_deleted: usize,
    pub files_deleted: usize,
}

/// Vide la corbeille : suppression définitive des pages puis effacement du disque
/// des fichiers qui ne sont plus référencés nulle part.
pub fn empty(vault: &mut Vault) -> Result<EmptyReport> {
    purge_before(vault, i64::MAX)
}

/// Vidage automatique : seulement les pages mises à la corbeille avant `cutoff_ms`.
/// Les fichiers ne sont effacés que s'il y a eu des pages supprimées.
pub fn purge_before(vault: &mut Vault, cutoff_ms: i64) -> Result<EmptyReport> {
    let roots: Vec<PageMeta> =
        list(&vault.conn)?.pages.into_iter().filter(|p| p.trashed_at.map_or(false, |t| t < cutoff_ms)).collect();
    if cutoff_ms != i64::MAX && roots.is_empty() {
        return Ok(EmptyReport { pages_deleted: 0, files_deleted: 0 });
    }
    let mut pages_deleted = 0;
    {
        let tx = vault.conn.transaction()?;
        for p in &roots {
            pages_deleted += pages::descendants(&tx, &p.id)?.len();
            pages::purge(&tx, &p.id)?;
        }
        tx.commit()?;
    }
    let files_deleted = files::purge_orphans(vault)? + crate::locked::purge_orphans(vault)?;
    Ok(EmptyReport { pages_deleted, files_deleted })
}
