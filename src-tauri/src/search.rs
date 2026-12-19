//! Recherche plein texte (FTS5).

use crate::error::Result;
use rusqlite::{params, Connection};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub page_id: String,
    pub title: String,
    pub icon: Option<String>,
    /// Extrait avec les termes trouvés entourés de `[[` et `]]`.
    pub snippet: String,
}

/// Transforme une saisie libre en requête FTS5 sûre : chaque mot devient un
/// préfixe entre guillemets (`"mot"*`), combinés en ET.
pub fn build_query(input: &str) -> Option<String> {
    let terms: Vec<String> = input
        .split_whitespace()
        .map(|t| t.replace('"', ""))
        .filter(|t| !t.is_empty())
        .map(|t| format!("\"{t}\"*"))
        .collect();
    if terms.is_empty() { None } else { Some(terms.join(" ")) }
}

pub fn search(conn: &Connection, input: &str, limit: usize) -> Result<Vec<SearchHit>> {
    let Some(q) = build_query(input) else { return Ok(vec![]) };
    let mut stmt = conn.prepare(
        "SELECT f.page_id, p.title, p.icon,
                snippet(pages_fts, 1, '[[', ']]', '…', 12)
         FROM pages_fts f JOIN pages p ON p.id = f.page_id
         WHERE pages_fts MATCH ?1 AND p.trashed_at IS NULL AND p.is_locked = 0 AND p.is_template = 0
         ORDER BY bm25(pages_fts, 10.0, 1.0)
         LIMIT ?2",
    )?;
    let hits = stmt.query_map(params![q, limit as i64], |r| {
        Ok(SearchHit { page_id: r.get(0)?, title: r.get(1)?, icon: r.get(2)?, snippet: r.get(3)? })
    })?;
    Ok(hits.collect::<rusqlite::Result<_>>()?)
}
