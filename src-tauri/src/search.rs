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

/// Pages qui citent le titre de `id` en toutes lettres sans y faire de lien.
/// Titres de moins de 3 caractères ignorés (trop de faux positifs).
pub fn unlinked_mentions(conn: &Connection, id: &str, limit: usize) -> Result<Vec<SearchHit>> {
    let title: String = conn.query_row("SELECT title FROM pages WHERE id = ?1", [id], |r| r.get(0))?;
    let phrase = title.replace('"', "").trim().to_string();
    if phrase.chars().count() < 3 {
        return Ok(vec![]);
    }
    let q = format!("text : \"{phrase}\"");
    let mut stmt = conn.prepare(
        "SELECT f.page_id, p.title, p.icon,
                snippet(pages_fts, 1, '[[', ']]', '…', 12)
         FROM pages_fts f JOIN pages p ON p.id = f.page_id
         WHERE pages_fts MATCH ?1 AND p.id != ?2 AND p.kind = 'document'
           AND p.trashed_at IS NULL AND p.is_locked = 0 AND p.is_template = 0
           AND NOT EXISTS (SELECT 1 FROM page_links l WHERE l.source_id = p.id AND l.target_id = ?2)
         ORDER BY bm25(pages_fts, 10.0, 1.0)
         LIMIT ?3",
    )?;
    let hits = stmt.query_map(params![q, id, limit as i64], |r| {
        Ok(SearchHit { page_id: r.get(0)?, title: r.get(1)?, icon: r.get(2)?, snippet: r.get(3)? })
    })?;
    Ok(hits.collect::<rusqlite::Result<_>>()?)
}
