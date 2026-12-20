//! Cases à cocher écrites dans les pages, rassemblées pour la vue Tâches.

use crate::error::{AppError, Result};
use crate::pages;
use rusqlite::Connection;
use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PageCheckbox {
    pub page_id: String,
    pub title: String,
    pub icon: Option<String>,
    /// Rang de la case dans la page (ordre du document, cases imbriquées comprises).
    pub index: usize,
    pub text: String,
    pub checked: bool,
    pub page_updated_at: i64,
}

fn text_of(node: &Value) -> String {
    match node.get("type").and_then(Value::as_str) {
        Some("text") => node.get("text").and_then(Value::as_str).unwrap_or("").to_string(),
        Some("pageLink") => node.pointer("/attrs/label").and_then(Value::as_str).unwrap_or("").to_string(),
        _ => node.get("content").and_then(Value::as_array).map(|c| c.iter().map(text_of).collect()).unwrap_or_default(),
    }
}

/// Parcourt les `taskItem` dans l'ordre du document.
fn walk<'a>(node: &'a Value, out: &mut Vec<&'a Value>) {
    if node.get("type").and_then(Value::as_str) == Some("taskItem") {
        out.push(node);
    }
    if let Some(children) = node.get("content").and_then(Value::as_array) {
        for c in children {
            walk(c, out);
        }
    }
}

/// (texte de la première ligne, cochée) pour chaque case du document.
pub fn items(doc: &Value) -> Vec<(String, bool)> {
    let mut nodes = Vec::new();
    walk(doc, &mut nodes);
    nodes
        .into_iter()
        .map(|n| {
            let first = n.get("content").and_then(Value::as_array).and_then(|c| c.first());
            let text = first.map(text_of).unwrap_or_default();
            (text.trim().to_string(), n.pointer("/attrs/checked").and_then(Value::as_bool).unwrap_or(false))
        })
        .collect()
}

/// Cases des pages de texte (hors corbeille, modèles et pages verrouillées), pages récentes d'abord.
pub fn list(conn: &Connection, include_checked: bool, limit: usize) -> Result<Vec<PageCheckbox>> {
    let mut stmt = conn.prepare(
        "SELECT p.id, p.title, p.icon, p.updated_at, c.data FROM pages p JOIN page_content c ON c.page_id = p.id
         WHERE p.kind = 'document' AND p.trashed_at IS NULL AND p.is_locked = 0 AND p.is_template = 0
           AND c.format = ?1 AND CAST(c.data AS TEXT) LIKE '%\"taskItem\"%'
         ORDER BY p.updated_at DESC",
    )?;
    let rows = stmt.query_map([pages::FORMAT_TIPTAP], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?, r.get::<_, i64>(3)?, r.get::<_, Vec<u8>>(4)?))
    })?;
    let mut out = Vec::new();
    for row in rows {
        let (page_id, title, icon, updated, data) = row?;
        let Ok(doc) = serde_json::from_slice::<Value>(&data) else { continue };
        for (index, (text, checked)) in items(&doc).into_iter().enumerate() {
            if text.is_empty() || (checked && !include_checked) {
                continue;
            }
            out.push(PageCheckbox { page_id: page_id.clone(), title: title.clone(), icon: icon.clone(), index, text, checked, page_updated_at: updated });
            if out.len() >= limit {
                return Ok(out);
            }
        }
    }
    Ok(out)
}

fn set_nth(node: &mut Value, target: usize, seen: &mut usize, checked: bool) -> bool {
    if node.get("type").and_then(Value::as_str) == Some("taskItem") {
        if *seen == target {
            node["attrs"]["checked"] = Value::Bool(checked);
            return true;
        }
        *seen += 1;
    }
    if let Some(children) = node.get_mut("content").and_then(Value::as_array_mut) {
        for c in children {
            if set_nth(c, target, seen, checked) {
                return true;
            }
        }
    }
    false
}

/// Coche ou décoche la case `index` de la page. `expected` protège d'une page modifiée entre-temps.
pub fn set(conn: &mut Connection, page_id: &str, index: usize, expected: &str, checked: bool) -> Result<()> {
    let page = pages::get(conn, page_id)?;
    if page.is_locked || page.kind != pages::KIND_DOCUMENT {
        return Err(AppError::Invalid("Page verrouillée ou sans cases à cocher".into()));
    }
    let mut doc = pages::get_content(conn, page_id)?.data;
    if items(&doc).get(index).map(|(t, _)| t.as_str()) != Some(expected.trim()) {
        return Err(AppError::Invalid("La page a changé : recharge la liste".into()));
    }
    let mut seen = 0;
    if !set_nth(&mut doc, index, &mut seen, checked) {
        return Err(AppError::NotFound(format!("case {index} de la page {page_id}")));
    }
    pages::save_content(conn, page_id, &doc)
}
