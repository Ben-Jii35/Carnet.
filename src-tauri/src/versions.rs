//! Historique des versions d'une page.
//!
//! Avant d'écrire un nouveau contenu, l'état précédent est conservé si la dernière
//! version a plus de [`SESSION_GAP_MS`] : on garde ainsi une version par « séance »
//! d'écriture, sans une entrée par frappe. Au plus [`KEEP`] versions par page.
//! Les pages verrouillées n'ont pas d'historique (il fuirait le contenu en clair).
//!
//! Une base de données a le sien : ses colonnes, ses vues, et les noms et valeurs de ses fiches
//! (le texte des fiches a son propre historique, page par page).

use crate::databases::{self, Property, View};
use crate::error::{AppError, Result};
use crate::pages::{self, PageContent};
use crate::util::now_ms;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::io::{Read, Write};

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
    if format == FORMAT_DATABASE {
        let state: DatabaseState = unpack(&data)?;
        return Ok(PageContent { page_id, format, data: serde_json::to_value(&state)? });
    }
    Ok(PageContent { page_id, format, data: serde_json::from_slice(&data)? })
}

/// Restaure une version : l'état actuel est d'abord conservé, la restauration est donc réversible.
pub fn restore(conn: &mut Connection, id: i64) -> Result<String> {
    let v = get(conn, id)?;
    if pages::get(conn, &v.page_id)?.is_locked {
        return Err(AppError::Invalid("Page verrouillée".into()));
    }
    if v.format == FORMAT_DATABASE {
        restore_database(conn, &v.page_id, serde_json::from_value(v.data)?)?;
        return Ok(v.page_id);
    }
    snapshot(conn, &v.page_id, None, true)?;
    pages::save_content_raw(conn, &v.page_id, &v.data)?;
    Ok(v.page_id)
}

// ---------- Bases de données ----------

pub const FORMAT_DATABASE: &str = "database-json";
/// Une version contient toute la base : on en garde moins que pour une page.
pub const KEEP_DATABASE: i64 = 20;

/// État d'une base à un moment donné.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DatabaseState {
    pub properties: Vec<Property>,
    pub views: Vec<View>,
    pub rows: Vec<RowState>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RowState {
    pub id: String,
    pub title: String,
    pub position: f64,
    /// Triées : deux états identiques donnent la même version.
    pub values: BTreeMap<String, Value>,
}

fn pack(state: &DatabaseState) -> Result<Vec<u8>> {
    let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
    z.write_all(&serde_json::to_vec(state)?)?;
    Ok(z.finish()?)
}

fn unpack(data: &[u8]) -> Result<DatabaseState> {
    let mut json = Vec::new();
    flate2::read::ZlibDecoder::new(data).read_to_end(&mut json)?;
    Ok(serde_json::from_slice(&json)?)
}

fn database_state(conn: &Connection, id: &str) -> Result<DatabaseState> {
    let rows = databases::rows(conn, id)?
        .into_iter()
        .map(|r| RowState { id: r.page.id, title: r.page.title, position: r.page.position, values: r.values.into_iter().collect() })
        .collect();
    Ok(DatabaseState { properties: databases::properties(conn, id)?, views: databases::views(conn, id)?, rows })
}

/// Avant un changement dans une base : garde son état, une fois par séance (ou toujours si `force`).
pub fn snapshot_database(conn: &Connection, id: &str, force: bool) -> Result<()> {
    let now = now_ms();
    let last: Option<(i64, Vec<u8>)> = conn
        .query_row(
            "SELECT created_at, CASE WHEN ?2 THEN data ELSE x'' END FROM page_versions WHERE page_id = ?1 ORDER BY created_at DESC, id DESC LIMIT 1",
            params![id, force],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    if !force && last.as_ref().is_some_and(|(t, _)| now - t < SESSION_GAP_MS) {
        return Ok(());
    }
    let page = pages::get(conn, id)?;
    let state = database_state(conn, id)?;
    // Une base encore vide n'a rien à retrouver.
    if page.is_locked || (state.rows.is_empty() && !force) {
        return Ok(());
    }
    let data = pack(&state)?;
    if last.is_some_and(|(_, d)| d == data) {
        return Ok(());
    }
    let files: std::collections::BTreeSet<&str> = state
        .properties
        .iter()
        .filter(|p| p.kind == "file")
        .flat_map(|p| state.rows.iter().filter_map(move |r| r.values.get(&p.id)?.as_array()))
        .flatten()
        .filter_map(|f| f["fileId"].as_str())
        .collect();
    conn.execute(
        "INSERT INTO page_versions (page_id, created_at, title, format, data, words, files) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![id, now, page.title, FORMAT_DATABASE, data, state.rows.len() as i64, serde_json::to_string(&files)?],
    )?;
    conn.execute(
        "DELETE FROM page_versions WHERE page_id = ?1 AND id NOT IN
           (SELECT id FROM page_versions WHERE page_id = ?1 ORDER BY created_at DESC, id DESC LIMIT ?2)",
        params![id, KEEP_DATABASE],
    )?;
    Ok(())
}

/// Même chose pour la base qui contient cette fiche. Rien si la page n'est pas une fiche.
pub fn snapshot_base_of(conn: &Connection, page_id: &str) -> Result<()> {
    let base: Option<String> = conn
        .query_row("SELECT b.id FROM pages p JOIN pages b ON b.id = p.parent_id AND b.kind = 'database' WHERE p.id = ?1", [page_id], |r| r.get(0))
        .optional()?;
    base.map_or(Ok(()), |id| snapshot_database(conn, &id, false))
}

/// Remet la base dans cet état. L'état actuel est gardé d'abord. Les fiches jetées depuis reviennent,
/// celles ajoutées depuis vont à la corbeille : rien n'est effacé pour de bon.
fn restore_database(conn: &mut Connection, id: &str, state: DatabaseState) -> Result<()> {
    let tx = conn.transaction()?;
    snapshot_database(&tx, id, true)?;
    let kept = |list: Vec<String>, id: &str| list.iter().any(|x| x == id);
    for p in databases::properties(&tx, id)? {
        if !kept(state.properties.iter().map(|x| x.id.clone()).collect(), &p.id) {
            databases::delete_property(&tx, &p.id)?;
        }
    }
    for p in &state.properties {
        tx.execute(
            "INSERT INTO db_properties (id, database_id, name, type, options, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, options = excluded.options, position = excluded.position",
            params![p.id, id, p.name, p.kind, p.options.to_string(), p.position],
        )?;
    }
    for v in &state.views {
        tx.execute(
            "INSERT INTO db_views (id, database_id, name, type, config, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, config = excluded.config, position = excluded.position",
            params![v.id, id, v.name, v.kind, v.config.to_string(), v.position],
        )?;
    }
    if !state.views.is_empty() {
        for v in databases::views(&tx, id)? {
            if !kept(state.views.iter().map(|x| x.id.clone()).collect(), &v.id) {
                tx.execute("DELETE FROM db_views WHERE id = ?1", [&v.id])?;
            }
        }
    }
    for r in databases::rows(&tx, id)? {
        if !state.rows.iter().any(|x| x.id == r.page.id) {
            pages::trash(&tx, &r.page.id)?;
        }
    }
    for r in &state.rows {
        let page = match pages::get(&tx, &r.id) {
            Ok(p) if p.parent_id.as_deref() == Some(id) => {
                if p.trashed_at.is_some() {
                    pages::restore(&tx, &p.id)?;
                }
                // Le nom d'une fiche verrouillée depuis reste le sien.
                if p.title != r.title && !p.is_locked {
                    pages::rename(&tx, &p.id, &r.title)?;
                }
                p.id
            }
            // Rangée ailleurs depuis : elle reste où elle est.
            Ok(_) => continue,
            // Effacée pour de bon : sa ligne revient, sans le texte qu'elle contenait.
            Err(_) => pages::create(&tx, Some(id), &r.title, "document")?.id,
        };
        tx.execute("UPDATE pages SET position = ?2 WHERE id = ?1", params![page, r.position])?;
        tx.execute("DELETE FROM db_values WHERE page_id = ?1 AND property_id IN (SELECT id FROM db_properties WHERE database_id = ?2)", params![page, id])?;
        for (prop, value) in &r.values {
            tx.execute(
                "INSERT INTO db_values (page_id, property_id, value) SELECT ?1, id, ?3 FROM db_properties WHERE id = ?2",
                params![page, prop, value.to_string()],
            )?;
        }
        crate::search::index_props(&tx, &page)?;
        pages::refresh_refs(&tx, &page)?;
    }
    tx.commit()?;
    Ok(())
}

/// À appeler au verrouillage d'une page : aucune version en clair ne doit rester.
pub fn purge(conn: &Connection, page_id: &str) -> Result<()> {
    conn.execute("DELETE FROM page_versions WHERE page_id = ?1", [page_id])?;
    Ok(())
}
