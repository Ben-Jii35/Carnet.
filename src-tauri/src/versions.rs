//! Historique des versions d'une page.
//!
//! Avant d'écrire un nouveau contenu, l'état précédent est conservé si la dernière
//! version a plus de [`SESSION_GAP_MS`] : on garde ainsi une version par « séance »
//! d'écriture, sans une entrée par frappe. Au plus [`KEEP`] versions par page.
//! Les pages verrouillées n'ont pas d'historique (il fuirait le contenu en clair).

use crate::error::{AppError, Result};
use crate::pages::{self, PageContent};
use crate::util::now_ms;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashSet;

pub const SESSION_GAP_MS: i64 = 10 * 60 * 1000;
pub const KEEP: i64 = 50;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionMeta {
    pub id: i64,
    pub page_id: String,
    pub created_at: i64,
    pub title: String,
    pub words: i64,
}

/// Vrai si un contenu sans texte vaut quand même d'être gardé : un dessin avec des formes,
/// une page qui n'a que des images, un tableau ou un autre bloc.
fn has_shapes(format: &str, data: &[u8]) -> bool {
    const BLANK: [&str; 11] = [
        "doc", "paragraph", "heading", "text", "hardBreak", "bulletList", "orderedList", "listItem", "taskList", "taskItem",
        "blockquote",
    ];
    fn has_block(node: &Value) -> bool {
        node["type"].as_str().is_some_and(|t| !BLANK.contains(&t))
            || node["content"].as_array().is_some_and(|c| c.iter().any(has_block))
    }
    let Ok(v) = serde_json::from_slice::<Value>(data) else { return false };
    match format {
        pages::FORMAT_EXCALIDRAW => v["elements"].as_array().is_some_and(|e| e.iter().any(|x| x["isDeleted"] != true)),
        pages::FORMAT_TIPTAP => has_block(&v),
        _ => false,
    }
}

fn word_count(text: &str) -> i64 {
    text.split_whitespace().filter(|w| w.chars().any(|c| c.is_alphanumeric())).count() as i64
}

/// Conserve le contenu actuel de la page comme version, si la séance précédente est terminée
/// (ou toujours si `force`). Ne fait rien si la page n'a pas encore de contenu ou si rien n'a changé.
pub fn snapshot(conn: &Connection, page_id: &str, next: Option<&Value>, force: bool) -> Result<()> {
    let page = pages::get(conn, page_id)?;
    if page.is_locked {
        return Ok(());
    }
    let current: Option<(String, Vec<u8>, String)> = conn
        .query_row("SELECT format, data, text FROM page_content WHERE page_id = ?1", [page_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .optional()?;
    let Some((format, data, text)) = current else { return Ok(()) };
    if format == "encrypted" || (text.trim().is_empty() && !force && !has_shapes(&format, &data)) {
        return Ok(());
    }
    if let Some(next) = next {
        if serde_json::from_slice::<Value>(&data).ok().as_ref() == Some(next) {
            return Ok(());
        }
    }
    let now = now_ms();
    if !force {
        let last: Option<i64> = conn
            .query_row("SELECT MAX(created_at) FROM page_versions WHERE page_id = ?1", [page_id], |r| r.get(0))
            .optional()?
            .flatten();
        // Même séance : la version de début de séance suffit.
        if last.is_some_and(|t| now - t < SESSION_GAP_MS) {
            return Ok(());
        }
    } else {
        // Même contenu que la dernière version : inutile de la dupliquer.
        let last: Option<Vec<u8>> = conn
            .query_row(
                "SELECT data FROM page_versions WHERE page_id = ?1 ORDER BY created_at DESC, id DESC LIMIT 1",
                [page_id],
                |r| r.get(0),
            )
            .optional()?;
        if last.as_deref() == Some(data.as_slice()) {
            return Ok(());
        }
    }
    conn.execute(
        "INSERT INTO page_versions (page_id, created_at, title, format, data, words, files) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![page_id, now, page.title, format, data, word_count(&text), files_of(&format, &data)?],
    )?;
    conn.execute(
        "DELETE FROM page_versions WHERE page_id = ?1 AND id NOT IN
           (SELECT id FROM page_versions WHERE page_id = ?1 ORDER BY created_at DESC, id DESC LIMIT ?2)",
        params![page_id, KEEP],
    )?;
    Ok(())
}

/// Fichiers du contenu d'une version, en liste JSON.
fn files_of(format: &str, data: &[u8]) -> Result<String> {
    let ids = match serde_json::from_slice::<Value>(data) {
        Ok(doc) => pages::derive(format, &doc).file_ids,
        Err(_) => Default::default(),
    };
    Ok(serde_json::to_string(&ids)?)
}

/// Fichiers dont une version a besoin : ceux de toutes les pages, ou d'une seule.
/// Complète au passage les versions enregistrées avant la migration 012.
pub fn used_files(conn: &Connection, page_id: Option<&str>) -> Result<HashSet<String>> {
    let pending: Vec<i64> =
        conn.prepare("SELECT id FROM page_versions WHERE files IS NULL")?.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    for id in pending {
        let (format, data): (String, Vec<u8>) =
            conn.query_row("SELECT format, data FROM page_versions WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        conn.execute("UPDATE page_versions SET files = ?2 WHERE id = ?1", params![id, files_of(&format, &data)?])?;
    }
    let mut st = conn.prepare(
        "SELECT DISTINCT j.value FROM page_versions v, json_each(v.files) j WHERE v.files <> '[]' AND (?1 IS NULL OR v.page_id = ?1)",
    )?;
    let ids = st.query_map([page_id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    Ok(ids)
}

pub fn list(conn: &Connection, page_id: &str) -> Result<Vec<VersionMeta>> {
    let mut st = conn.prepare(
        "SELECT id, page_id, created_at, title, words FROM page_versions WHERE page_id = ?1 ORDER BY created_at DESC, id DESC",
    )?;
    let rows = st
        .query_map([page_id], |r| {
            Ok(VersionMeta { id: r.get(0)?, page_id: r.get(1)?, created_at: r.get(2)?, title: r.get(3)?, words: r.get(4)? })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn get(conn: &Connection, id: i64) -> Result<PageContent> {
    let (page_id, format, data): (String, String, Vec<u8>) = conn
        .query_row("SELECT page_id, format, data FROM page_versions WHERE id = ?1", [id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("version {id}")))?;
    Ok(PageContent { page_id, format, data: serde_json::from_slice(&data)? })
}

/// Restaure une version : l'état actuel est d'abord conservé, la restauration est donc réversible.
pub fn restore(conn: &mut Connection, id: i64) -> Result<String> {
    let v = get(conn, id)?;
    if pages::get(conn, &v.page_id)?.is_locked {
        return Err(AppError::Invalid("Page verrouillée".into()));
    }
    snapshot(conn, &v.page_id, None, true)?;
    pages::save_content_raw(conn, &v.page_id, &v.data)?;
    Ok(v.page_id)
}

/// À appeler au verrouillage d'une page : aucune version en clair ne doit rester.
pub fn purge(conn: &Connection, page_id: &str) -> Result<()> {
    conn.execute("DELETE FROM page_versions WHERE page_id = ?1", [page_id])?;
    Ok(())
}
