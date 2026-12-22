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

/// Met à jour le texte cherchable des colonnes d'une ligne de base (vue `fts_props`).
/// Vide pour une page verrouillée ou qui n'est pas une ligne.
pub fn index_props(conn: &Connection, page_id: &str) -> Result<()> {
    conn.execute(
        "UPDATE pages_fts SET props =
           (SELECT group_concat(txt, ' · ') FROM (SELECT txt FROM fts_props WHERE page_id = ?1 AND txt <> '' ORDER BY position))
         WHERE rowid = (SELECT rowid FROM pages WHERE id = ?1)",
        [page_id],
    )?;
    Ok(())
}

/// Lignes qui ont une valeur pour cette propriété.
pub fn pages_with_property(conn: &Connection, property_id: &str) -> Result<Vec<String>> {
    let mut stmt = conn.prepare("SELECT page_id FROM db_values WHERE property_id = ?1")?;
    let ids = stmt.query_map([property_id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    Ok(ids)
}

/// Le titre d'une page a changé : met à jour les lignes qui pointent vers elle par une relation.
pub fn index_relations_to(conn: &Connection, page_id: &str) -> Result<()> {
    let mut stmt = conn.prepare(
        "SELECT DISTINCT v.page_id FROM db_values v JOIN db_properties pr ON pr.id = v.property_id
         WHERE pr.type = 'relation' AND instr(v.value, ?1) > 0",
    )?;
    let ids: Vec<String> = stmt.query_map([page_id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    ids.iter().try_for_each(|id| index_props(conn, id))
}

pub fn search(conn: &Connection, input: &str, limit: usize) -> Result<Vec<SearchHit>> {
    let Some(q) = build_query(input) else { return Ok(vec![]) };
    let mut stmt = conn.prepare(
        "SELECT f.page_id, p.title, p.icon,
                snippet(pages_fts, 1, '[[', ']]', '…', 12),
                snippet(pages_fts, 3, '[[', ']]', '…', 12)
         FROM pages_fts f JOIN pages p ON p.id = f.page_id
         WHERE pages_fts MATCH ?1 AND p.trashed_at IS NULL AND p.is_locked = 0 AND p.is_template = 0
         ORDER BY bm25(pages_fts, 10.0, 1.0)
         LIMIT ?2",
    )?;
    let hits = stmt.query_map(params![q, limit as i64], |r| {
        // Extrait des colonnes si c'est là que se trouve le mot cherché.
        let text: String = r.get(3)?;
        let props: Option<String> = r.get(4)?;
        let snippet = match props {
            Some(p) if p.contains("[[") && !text.contains("[[") => p,
            _ => text,
        };
        Ok(SearchHit { page_id: r.get(0)?, title: r.get(1)?, icon: r.get(2)?, snippet })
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
