//! Recherche plein texte (FTS5).

use crate::error::Result;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub page_id: String,
    pub title: String,
    pub icon: Option<String>,
    /// Extrait avec les termes trouvés entourés de `[[` et `]]`.
    pub snippet: String,
    /// Le passage trouvé est dans un fichier joint, pas dans le texte de la page.
    #[serde(default)]
    pub in_file: bool,
}

/// Transforme une saisie libre en requête FTS5 sûre. Chaque mot devient un préfixe entre guillemets
/// (`"mot"*`), combinés en ET ; `"mots exacts"` (ou « … ») reste une expression ; `-mot` exclut.
/// Une saisie qui n'aurait que des exclusions les cherche au contraire (« -12 »).
pub fn build_query(input: &str) -> Option<String> {
    let mut wanted: Vec<String> = Vec::new();
    let mut excluded: Vec<String> = Vec::new();
    let mut rest = input.trim_start();
    while let Some(first) = rest.chars().next() {
        let minus = first == '-' && rest[1..].starts_with(|c: char| !c.is_whitespace() && c != '-');
        if minus {
            rest = &rest[1..];
        }
        let quote = rest.chars().next().and_then(|c| match c {
            '"' => Some('"'),
            '«' => Some('»'),
            '“' => Some('”'),
            _ => None,
        });
        // Un guillemet jamais fermé vaut un mot comme un autre : la phrase est en cours de frappe.
        let phrase = quote.and_then(|end| {
            let start = rest.chars().next()?.len_utf8();
            let len = rest[start..].find(end)?;
            Some((&rest[start..start + len], start + len + end.len_utf8()))
        });
        let (text, used, exact) = match phrase {
            Some((p, n)) => (p, n, true),
            None => {
                let n = rest.find(char::is_whitespace).unwrap_or(rest.len());
                (&rest[..n], n, false)
            }
        };
        let clean = text.replace(['"', '«', '»', '“', '”'], " ");
        let clean = clean.split_whitespace().collect::<Vec<_>>().join(" ");
        if clean.chars().any(char::is_alphanumeric) {
            let term = format!("\"{clean}\"{}", if exact { "" } else { "*" });
            if minus { &mut excluded } else { &mut wanted }.push(term);
        }
        rest = rest[used..].trim_start();
    }
    if wanted.is_empty() {
        wanted = std::mem::take(&mut excluded);
    }
    if wanted.is_empty() {
        return None;
    }
    let mut q = wanted.join(" AND ");
    if !excluded.is_empty() {
        q = format!("({q}) NOT ({})", excluded.join(" OR "));
    }
    Some(q)
}

/// Met à jour dans l'index les noms et les textes des fichiers d'une page. Rien pour une page verrouillée.
pub fn index_files(conn: &Connection, page_id: &str) -> Result<()> {
    conn.prepare_cached(
        "UPDATE pages_fts SET files =
           (SELECT group_concat(coalesce(f.original_name, '') || ' ' || coalesce(t.text, ''), ' · ')
            FROM file_refs r JOIN files f ON f.id = r.file_id AND f.category <> 'images'
            JOIN pages p ON p.id = r.page_id AND p.is_locked = 0
            LEFT JOIN file_text t ON t.file_id = f.id WHERE r.page_id = ?1)
         WHERE rowid = (SELECT rowid FROM pages WHERE id = ?1)",
    )?
    .execute([page_id])?;
    Ok(())
}

/// Texte cherchable de chaque colonne d'une ligne (`?1`) : noms des choix et titres des pages liées
/// plutôt que leurs identifiants. Vide pour une page verrouillée ou qui n'est pas une ligne.
/// Même lecture que la migration 011, qui a rempli l'index des coffres existants.
const PROPS_OF_ROW: &str = "
SELECT pr.position AS position,
  CASE pr.type
    WHEN 'select' THEN (
      SELECT json_extract(c.value, '$.name') FROM json_each(pr.options, '$.choices') c
      WHERE json_extract(c.value, '$.id') = json_extract(v.value, '$'))
    WHEN 'multi_select' THEN (
      SELECT group_concat(json_extract(c.value, '$.name'), ', ') FROM json_each(pr.options, '$.choices') c
      WHERE json_extract(c.value, '$.id') IN (SELECT value FROM json_each(v.value)))
    WHEN 'relation' THEN (
      SELECT group_concat(t.title, ', ') FROM pages t WHERE t.id IN (SELECT value FROM json_each(v.value)))
    WHEN 'text' THEN json_extract(v.value, '$')
    WHEN 'url' THEN json_extract(v.value, '$')
    WHEN 'number' THEN json_extract(v.value, '$')
    WHEN 'date' THEN json_extract(v.value, '$')
    WHEN 'file' THEN (SELECT group_concat(json_extract(f.value, '$.name'), ', ') FROM json_each(v.value) f)
  END AS txt
FROM db_values v
JOIN db_properties pr ON pr.id = v.property_id
JOIN pages p ON p.id = v.page_id AND p.parent_id = pr.database_id AND p.is_locked = 0
WHERE v.page_id = ?1";

/// Met à jour dans l'index le texte des colonnes d'une ligne de base.
pub fn index_props(conn: &Connection, page_id: &str) -> Result<()> {
    let mut stmt = conn.prepare_cached(&format!(
        "UPDATE pages_fts SET props =
           (SELECT group_concat(txt, ' · ') FROM (SELECT txt FROM ({PROPS_OF_ROW}) WHERE txt <> '' ORDER BY position))
         WHERE rowid = (SELECT rowid FROM pages WHERE id = ?1)"
    ))?;
    stmt.execute([page_id])?;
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

/// Limites de la recherche ; un champ vide ne filtre rien.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Filters {
    /// Type de page (`document`, `database`…).
    pub kind: Option<String>,
    pub category: Option<String>,
    /// Modifiée depuis cet instant (ms).
    pub since: Option<i64>,
}

pub fn search(conn: &Connection, input: &str, limit: usize) -> Result<Vec<SearchHit>> {
    search_filtered(conn, input, &Filters::default(), limit)
}

pub fn search_filtered(conn: &Connection, input: &str, f: &Filters, limit: usize) -> Result<Vec<SearchHit>> {
    let Some(q) = build_query(input) else { return Ok(vec![]) };
    let mut stmt = conn.prepare(
        "SELECT f.page_id, p.title, p.icon,
                snippet(pages_fts, 1, '[[', ']]', '…', 12),
                snippet(pages_fts, 3, '[[', ']]', '…', 12),
                snippet(pages_fts, 4, '[[', ']]', '…', 12)
         FROM pages_fts f JOIN pages p ON p.id = f.page_id
         WHERE pages_fts MATCH ?1 AND p.trashed_at IS NULL AND p.is_locked = 0 AND p.is_template = 0
           AND (?3 IS NULL OR p.kind = ?3)
           AND (?4 IS NULL OR p.updated_at >= ?4)
           AND (?5 IS NULL OR EXISTS (SELECT 1 FROM item_categories i
                                      WHERE i.item_type = 'page' AND i.item_id = p.id AND i.category_id = ?5))
         ORDER BY bm25(pages_fts, 10.0, 1.0)
         LIMIT ?2",
    )?;
    let hits = stmt.query_map(params![q, limit as i64, f.kind, f.since, f.category], |r| {
        // Extrait des colonnes si c'est là que se trouve le mot cherché.
        let text: String = r.get(3)?;
        let props: Option<String> = r.get(4)?;
        let files: Option<String> = r.get(5)?;
        let found = |s: &Option<String>| s.as_deref().is_some_and(|s| s.contains("[["));
        let in_file = !text.contains("[[") && !found(&props) && found(&files);
        let snippet = match props {
            _ if in_file => files.unwrap_or_default(),
            Some(p) if p.contains("[[") && !text.contains("[[") => p,
            _ => text,
        };
        Ok(SearchHit { page_id: r.get(0)?, title: r.get(1)?, icon: r.get(2)?, snippet, in_file })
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
        Ok(SearchHit { page_id: r.get(0)?, title: r.get(1)?, icon: r.get(2)?, snippet: r.get(3)?, in_file: false })
    })?;
    Ok(hits.collect::<rusqlite::Result<_>>()?)
}
