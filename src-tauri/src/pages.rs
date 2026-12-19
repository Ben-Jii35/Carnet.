//! Pages : arborescence, contenu, corbeille.

use crate::error::{AppError, Result};
use crate::files;
use crate::util::{new_id, now_ms};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeSet;

pub const FORMAT_TIPTAP: &str = "tiptap-json";

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PageMeta {
    pub id: String,
    pub parent_id: Option<String>,
    pub kind: String,
    pub title: String,
    pub icon: Option<String>,
    pub position: f64,
    pub is_favorite: bool,
    pub is_locked: bool,
    pub is_template: bool,
    pub cover_file: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub trashed_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageContent {
    pub page_id: String,
    pub format: String,
    /// Document JSON (TipTap pour les pages « document »).
    pub data: Value,
}

const META_COLS: &str = "id, parent_id, kind, title, icon, position, is_favorite, is_locked, \
                         created_at, updated_at, trashed_at, is_template, cover_file";

fn row_to_meta(r: &Row) -> rusqlite::Result<PageMeta> {
    Ok(PageMeta {
        id: r.get(0)?,
        parent_id: r.get(1)?,
        kind: r.get(2)?,
        title: r.get(3)?,
        icon: r.get(4)?,
        position: r.get(5)?,
        is_favorite: r.get::<_, i64>(6)? != 0,
        is_locked: r.get::<_, i64>(7)? != 0,
        created_at: r.get(8)?,
        updated_at: r.get(9)?,
        trashed_at: r.get(10)?,
        is_template: r.get::<_, i64>(11)? != 0,
        cover_file: r.get(12)?,
    })
}

pub fn get(conn: &Connection, id: &str) -> Result<PageMeta> {
    conn.query_row(&format!("SELECT {META_COLS} FROM pages WHERE id = ?1"), [id], row_to_meta)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("page {id}")))
}

/// Toutes les pages (vivantes et à la corbeille). Le front construit l'arbre.
pub fn list(conn: &Connection) -> Result<Vec<PageMeta>> {
    let mut stmt =
        conn.prepare(&format!("SELECT {META_COLS} FROM pages ORDER BY parent_id, position"))?;
    let rows = stmt.query_map([], row_to_meta)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn next_position(conn: &Connection, parent_id: Option<&str>) -> Result<f64> {
    let max: Option<f64> = conn.query_row(
        "SELECT MAX(position) FROM pages WHERE parent_id IS ?1 AND trashed_at IS NULL",
        [parent_id],
        |r| r.get(0),
    )?;
    Ok(max.map(|m| m + 1.0).unwrap_or(1.0))
}

pub fn create(conn: &Connection, parent_id: Option<&str>, title: &str, kind: &str) -> Result<PageMeta> {
    if let Some(p) = parent_id {
        let parent = get(conn, p)?;
        if parent.trashed_at.is_some() {
            return Err(AppError::Invalid("Impossible de créer une sous-page dans la corbeille".into()));
        }
    }
    let id = new_id();
    let now = now_ms();
    let pos = next_position(conn, parent_id)?;
    conn.execute(
        "INSERT INTO pages (id, parent_id, kind, title, position, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        params![id, parent_id, kind, title, pos, now],
    )?;
    let empty = serde_json::json!({ "type": "doc", "content": [{ "type": "paragraph" }] });
    conn.execute(
        "INSERT INTO page_content (page_id, format, data, text) VALUES (?1, ?2, ?3, '')",
        params![id, FORMAT_TIPTAP, serde_json::to_vec(&empty)?],
    )?;
    conn.execute(
        "INSERT INTO pages_fts (title, text, page_id) VALUES (?1, '', ?2)",
        params![title, id],
    )?;
    get(conn, &id)
}

pub fn rename(conn: &Connection, id: &str, title: &str) -> Result<PageMeta> {
    let n = conn.execute(
        "UPDATE pages SET title = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, title, now_ms()],
    )?;
    if n == 0 {
        return Err(AppError::NotFound(format!("page {id}")));
    }
    conn.execute("UPDATE pages_fts SET title = ?2 WHERE page_id = ?1", params![id, title])?;
    get(conn, id)
}

pub fn set_icon(conn: &Connection, id: &str, icon: Option<&str>) -> Result<PageMeta> {
    conn.execute(
        "UPDATE pages SET icon = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, icon, now_ms()],
    )?;
    get(conn, id)
}

pub fn set_template(conn: &Connection, id: &str, template: bool) -> Result<PageMeta> {
    conn.execute("UPDATE pages SET is_template = ?2 WHERE id = ?1", params![id, template as i64])?;
    get(conn, id)
}

/// Définit (ou retire) l'image de couverture. Le fichier compte comme une référence de la page.
pub fn set_cover(conn: &mut Connection, id: &str, file_id: Option<&str>) -> Result<PageMeta> {
    let tx = conn.transaction()?;
    tx.execute(
        "UPDATE pages SET cover_file = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, file_id, now_ms()],
    )?;
    let data: Option<Vec<u8>> = tx
        .query_row("SELECT data FROM page_content WHERE page_id = ?1 AND format = ?2", params![id, FORMAT_TIPTAP], |r| r.get(0))
        .optional()?;
    let mut ids = match data {
        Some(d) => extract_file_ids(&serde_json::from_slice(&d)?),
        None => BTreeSet::new(),
    };
    if let Some(f) = file_id {
        ids.insert(f.to_string());
    }
    files::set_page_refs(&tx, id, &ids)?;
    tx.commit()?;
    get(conn, id)
}

/// Pages vivantes qui contiennent un lien vers `id`.
pub fn backlinks(conn: &Connection, id: &str) -> Result<Vec<PageMeta>> {
    let cols = META_COLS.split(", ").map(|c| format!("p.{}", c.trim())).collect::<Vec<_>>().join(", ");
    let mut stmt = conn.prepare(&format!(
        "SELECT {cols} FROM page_links l JOIN pages p ON p.id = l.source_id
         WHERE l.target_id = ?1 AND p.trashed_at IS NULL AND p.id != ?1 ORDER BY p.title"
    ))?;
    let rows = stmt.query_map([id], row_to_meta)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn set_favorite(conn: &Connection, id: &str, favorite: bool) -> Result<PageMeta> {
    conn.execute("UPDATE pages SET is_favorite = ?2 WHERE id = ?1", params![id, favorite as i64])?;
    get(conn, id)
}

/// Identifiants de la page et de toutes ses descendantes.
pub fn descendants(conn: &Connection, id: &str) -> Result<Vec<String>> {
    let mut stmt = conn.prepare(
        "WITH RECURSIVE sub(id) AS (
            SELECT ?1 UNION ALL SELECT p.id FROM pages p JOIN sub ON p.parent_id = sub.id
         ) SELECT id FROM sub",
    )?;
    let ids = stmt.query_map([id], |r| r.get(0))?;
    Ok(ids.collect::<rusqlite::Result<_>>()?)
}

/// Déplace une page sous `new_parent` à l'index `index` parmi ses frères vivants.
pub fn move_page(conn: &Connection, id: &str, new_parent: Option<&str>, index: usize) -> Result<PageMeta> {
    if let Some(p) = new_parent {
        if descendants(conn, id)?.iter().any(|d| d == p) {
            return Err(AppError::Invalid("Impossible de déplacer une page dans elle-même".into()));
        }
    }
    let mut stmt = conn.prepare(
        "SELECT position FROM pages WHERE parent_id IS ?1 AND trashed_at IS NULL AND id != ?2
         ORDER BY position",
    )?;
    let siblings: Vec<f64> =
        stmt.query_map(params![new_parent, id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    let index = index.min(siblings.len());
    let pos = match (index.checked_sub(1).map(|i| siblings[i]), siblings.get(index)) {
        (None, None) => 1.0,
        (None, Some(&next)) => next - 1.0,
        (Some(prev), None) => prev + 1.0,
        (Some(prev), Some(&next)) => (prev + next) / 2.0,
    };
    conn.execute(
        "UPDATE pages SET parent_id = ?2, position = ?3, updated_at = ?4 WHERE id = ?1",
        params![id, new_parent, pos, now_ms()],
    )?;
    get(conn, id)
}

/// Met une page et ses sous-pages à la corbeille. Leurs fichiers restent sur disque.
pub fn trash(conn: &Connection, id: &str) -> Result<()> {
    let now = now_ms();
    for d in descendants(conn, id)? {
        conn.execute(
            "UPDATE pages SET trashed_at = ?2 WHERE id = ?1 AND trashed_at IS NULL",
            params![d, now],
        )?;
    }
    Ok(())
}

/// Restaure une page et les sous-pages supprimées en même temps qu'elle.
/// Si son parent est encore à la corbeille, elle revient à la racine.
pub fn restore(conn: &Connection, id: &str) -> Result<PageMeta> {
    let page = get(conn, id)?;
    let Some(at) = page.trashed_at else { return Ok(page) };
    for d in descendants(conn, id)? {
        conn.execute("UPDATE pages SET trashed_at = NULL WHERE id = ?1 AND trashed_at = ?2", params![d, at])?;
    }
    if let Some(parent) = &page.parent_id {
        let parent_trashed: bool = conn
            .query_row("SELECT trashed_at IS NOT NULL FROM pages WHERE id = ?1", [parent], |r| r.get(0))
            .optional()?
            .unwrap_or(true);
        if parent_trashed {
            let pos = next_position(conn, None)?;
            conn.execute("UPDATE pages SET parent_id = NULL, position = ?2 WHERE id = ?1", params![id, pos])?;
        }
    }
    get(conn, id)
}

/// Supprime définitivement une page à la corbeille et ses descendantes.
/// Les fichiers devenus orphelins sont marqués ; ils seront effacés par `files::purge_orphans`.
pub fn purge(conn: &Connection, id: &str) -> Result<()> {
    let ids = descendants(conn, id)?;
    // Des enfants aux parents pour respecter la clé étrangère parent_id.
    for d in ids.iter().rev() {
        let file_ids = files::refs_of_page(conn, d)?;
        conn.execute("DELETE FROM pages_fts WHERE page_id = ?1", [d])?;
        conn.execute("DELETE FROM pages WHERE id = ?1", [d])?;
        files::mark_orphans(conn, &file_ids)?;
    }
    Ok(())
}

pub fn get_content(conn: &Connection, id: &str) -> Result<PageContent> {
    let (format, data): (String, Vec<u8>) = conn
        .query_row("SELECT format, data FROM page_content WHERE page_id = ?1", [id], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("contenu de la page {id}")))?;
    Ok(PageContent { page_id: id.to_string(), format, data: serde_json::from_slice(&data)? })
}

/// Enregistre le document d'une page et recalcule les données dérivées
/// (texte brut, index de recherche, références de fichiers, liens) dans une transaction.
pub fn save_content(conn: &mut Connection, id: &str, doc: &Value) -> Result<()> {
    let page = get(conn, id)?;
    if page.is_locked {
        return Err(AppError::Invalid("Page verrouillée".into()));
    }
    let text = extract_text(doc);
    let mut file_ids = extract_file_ids(doc);
    if let Some(c) = &page.cover_file {
        file_ids.insert(c.clone());
    }
    let links = extract_page_links(doc);
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO page_content (page_id, format, data, text) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(page_id) DO UPDATE SET format = excluded.format, data = excluded.data, text = excluded.text",
        params![id, FORMAT_TIPTAP, serde_json::to_vec(doc)?, text],
    )?;
    tx.execute("UPDATE pages SET updated_at = ?2 WHERE id = ?1", params![id, now_ms()])?;
    tx.execute("DELETE FROM pages_fts WHERE page_id = ?1", [id])?;
    tx.execute(
        "INSERT INTO pages_fts (title, text, page_id) VALUES (?1, ?2, ?3)",
        params![page.title, text, id],
    )?;
    files::set_page_refs(&tx, id, &file_ids)?;
    tx.execute("DELETE FROM page_links WHERE source_id = ?1", [id])?;
    for target in &links {
        tx.execute(
            "INSERT OR IGNORE INTO page_links (source_id, target_id)
             SELECT ?1, id FROM pages WHERE id = ?2",
            params![id, target],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Types de nœuds TipTap considérés comme des blocs (saut de ligne dans le texte brut).
fn is_block(node_type: &str) -> bool {
    !matches!(node_type, "text" | "hardBreak" | "mention")
}

/// Texte brut d'un document TipTap, un bloc par ligne.
pub fn extract_text(doc: &Value) -> String {
    fn walk(node: &Value, out: &mut String) {
        if let Some(t) = node.get("text").and_then(Value::as_str) {
            out.push_str(t);
        }
        let ty = node.get("type").and_then(Value::as_str).unwrap_or("");
        if ty == "hardBreak" {
            out.push('\n');
        }
        if let Some(children) = node.get("content").and_then(Value::as_array) {
            for c in children {
                walk(c, out);
            }
        }
        if is_block(ty) && !out.ends_with('\n') && !out.is_empty() {
            out.push('\n');
        }
    }
    let mut out = String::new();
    walk(doc, &mut out);
    out.trim_end().to_string()
}

/// Tous les `attrs.fileId` du document (images aujourd'hui, pièces jointes demain).
pub fn extract_file_ids(doc: &Value) -> BTreeSet<String> {
    let mut ids = BTreeSet::new();
    collect_attr(doc, "fileId", &mut ids);
    ids
}

/// Tous les `attrs.pageId` du document (liens vers d'autres pages, V2).
pub fn extract_page_links(doc: &Value) -> BTreeSet<String> {
    let mut ids = BTreeSet::new();
    collect_attr(doc, "pageId", &mut ids);
    ids
}

fn collect_attr(node: &Value, attr: &str, out: &mut BTreeSet<String>) {
    if let Some(v) = node.pointer(&format!("/attrs/{attr}")).and_then(Value::as_str) {
        if !v.is_empty() {
            out.insert(v.to_string());
        }
    }
    if let Some(marks) = node.get("marks").and_then(Value::as_array) {
        for m in marks {
            collect_attr(m, attr, out);
        }
    }
    if let Some(children) = node.get("content").and_then(Value::as_array) {
        for c in children {
            collect_attr(c, attr, out);
        }
    }
}
