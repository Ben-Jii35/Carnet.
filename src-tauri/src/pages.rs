//! Pages : arborescence, contenu, corbeille.

use crate::error::{AppError, Result};
use crate::files;
use crate::util::{new_id, now_ms};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeSet;

pub const FORMAT_TIPTAP: &str = "tiptap-json";
pub const FORMAT_EXCALIDRAW: &str = "excalidraw-json";
pub const FORMAT_MINDMAP: &str = "mindmap-json";

/// Types de pages et leur format de contenu.
pub const KIND_DOCUMENT: &str = "document";
pub const KIND_DRAWING: &str = "drawing";
pub const KIND_MINDMAP: &str = "mindmap";
/// Dossier : sert uniquement à ranger des pages ; son contenu reste un document vide.
pub const KIND_FOLDER: &str = "folder";

/// Format de contenu associé à un type de page. Les bases de données gardent
/// un document TipTap (description) : leurs lignes sont des pages enfants.
pub fn format_for_kind(kind: &str) -> &'static str {
    match kind {
        KIND_DRAWING => FORMAT_EXCALIDRAW,
        KIND_MINDMAP => FORMAT_MINDMAP,
        _ => FORMAT_TIPTAP,
    }
}

/// Contenu vide d'un nouveau type de page.
pub fn empty_content(kind: &str) -> Value {
    match kind {
        KIND_DRAWING => serde_json::json!({ "elements": [], "appState": {}, "files": {} }),
        KIND_MINDMAP => serde_json::json!({
            "root": { "id": "root", "text": "", "children": [] }
        }),
        _ => serde_json::json!({ "type": "doc", "content": [{ "type": "paragraph" }] }),
    }
}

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
    if !matches!(kind, KIND_DOCUMENT | KIND_DRAWING | KIND_MINDMAP | KIND_FOLDER | "database") {
        return Err(AppError::Invalid(format!("Type de page inconnu : {kind}")));
    }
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
    let empty = empty_content(kind);
    conn.execute(
        "INSERT INTO page_content (page_id, format, data, text) VALUES (?1, ?2, ?3, '')",
        params![id, format_for_kind(kind), serde_json::to_vec(&empty)?],
    )?;
    conn.execute(
        "INSERT INTO pages_fts (rowid, title, text, page_id) VALUES ((SELECT rowid FROM pages WHERE id = ?2), ?1, '', ?2)",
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
    conn.execute("UPDATE pages_fts SET title = ?2 WHERE rowid = (SELECT rowid FROM pages WHERE id = ?1)", params![id, title])?;
    crate::search::index_relations_to(conn, id)?;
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
    let data: Option<(String, Vec<u8>)> = tx
        .query_row("SELECT format, data FROM page_content WHERE page_id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let mut ids = match data {
        Some((format, d)) => derive(&format, &serde_json::from_slice(&d)?).file_ids,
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

/// Tous les liens entre pages vivantes (pour la vue graphe), sans doublon ni boucle.
pub fn all_links(conn: &Connection) -> Result<Vec<(String, String)>> {
    let mut stmt = conn.prepare(
        "SELECT DISTINCT l.source_id, l.target_id FROM page_links l
         JOIN pages s ON s.id = l.source_id JOIN pages t ON t.id = l.target_id
         WHERE s.trashed_at IS NULL AND t.trashed_at IS NULL AND s.id != t.id
         ORDER BY l.source_id, l.target_id",
    )?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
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
    // Une ligne sortie de sa base (ou qui y revient) change de colonnes.
    crate::search::index_props(conn, id)?;
    get(conn, id)
}

/// Range les pages `ids` (enfants de `parent`) dans cet ordre, sans toucher à leur date de modification.
/// Les ids qui ne sont pas des enfants vivants de `parent` sont ignorés.
pub fn reorder(conn: &mut Connection, parent: Option<&str>, ids: &[String]) -> Result<()> {
    let tx = conn.transaction()?;
    for (i, id) in ids.iter().enumerate() {
        tx.execute(
            "UPDATE pages SET position = ?3 WHERE id = ?1 AND parent_id IS ?2 AND trashed_at IS NULL",
            params![id, parent, (i + 1) as f64],
        )?;
    }
    tx.commit()?;
    Ok(())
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
        conn.execute("DELETE FROM pages_fts WHERE rowid = (SELECT rowid FROM pages WHERE id = ?1)", [d])?;
        conn.execute("DELETE FROM pages WHERE id = ?1", [d])?;
        files::mark_orphans(conn, &file_ids)?;
    }
    Ok(())
}

/// Copie une page (document, dessin, carte mentale) juste à côté de l'originale, avec son contenu.
pub fn duplicate(conn: &mut Connection, id: &str) -> Result<PageMeta> {
    let src = get(conn, id)?;
    if src.is_locked {
        return Err(AppError::Invalid("Une page verrouillée ne peut pas être dupliquée".into()));
    }
    if !matches!(src.kind.as_str(), KIND_DOCUMENT | KIND_DRAWING | KIND_MINDMAP) {
        return Err(AppError::Invalid("Seules les pages, dessins et cartes mentales peuvent être dupliqués".into()));
    }
    let content = get_content(conn, id)?;
    let title = if src.title.trim().is_empty() { String::new() } else { format!("{} (copie)", src.title) };
    let copy = create(conn, src.parent_id.as_deref(), &title, &src.kind)?;
    save_content_raw(conn, &copy.id, &content.data)?;
    if let Some(icon) = &src.icon {
        set_icon(conn, &copy.id, Some(icon))?;
    }
    let siblings: Vec<String> = list(conn)?
        .into_iter()
        .filter(|p| p.parent_id == src.parent_id && p.trashed_at.is_none() && p.id != copy.id)
        .map(|p| p.id)
        .collect();
    let index = siblings.iter().position(|x| x == id).map(|i| i + 1).unwrap_or(siblings.len());
    move_page(conn, &copy.id, src.parent_id.as_deref(), index)
}

pub fn get_content(conn: &Connection, id: &str) -> Result<PageContent> {
    let (format, data): (String, Vec<u8>) = conn
        .query_row("SELECT format, data FROM page_content WHERE page_id = ?1", [id], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("contenu de la page {id}")))?;
    if format == "encrypted" {
        return Err(AppError::Invalid("Page verrouillée : déverrouille-la d'abord".into()));
    }
    Ok(PageContent { page_id: id.to_string(), format, data: serde_json::from_slice(&data)? })
}

/// Enregistre le document d'une page et recalcule les données dérivées
/// (texte brut, index de recherche, références de fichiers, liens) dans une transaction.
pub fn save_content(conn: &mut Connection, id: &str, doc: &Value) -> Result<()> {
    // Historique : l'état précédent est gardé au début de chaque séance d'écriture.
    crate::versions::snapshot(conn, id, Some(doc), false)?;
    save_content_raw(conn, id, doc)
}

/// Comme [`save_content`], sans toucher à l'historique.
pub fn save_content_raw(conn: &mut Connection, id: &str, doc: &Value) -> Result<()> {
    let page = get(conn, id)?;
    if page.is_locked {
        return Err(AppError::Invalid("Page verrouillée".into()));
    }
    let tx = conn.transaction()?;
    write_content(&tx, &page, doc)?;
    tx.commit()?;
    Ok(())
}

/// Écrit le contenu en clair et ses données dérivées (à appeler dans une transaction).
pub fn write_content(conn: &Connection, page: &PageMeta, doc: &Value) -> Result<()> {
    let id = page.id.as_str();
    let format = format_for_kind(&page.kind);
    validate(format, doc)?;
    let Derived { text, mut file_ids, links } = derive(format, doc);
    if let Some(c) = &page.cover_file {
        file_ids.insert(c.clone());
    }
    conn.execute(
        "INSERT INTO page_content (page_id, format, data, text) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(page_id) DO UPDATE SET format = excluded.format, data = excluded.data, text = excluded.text",
        params![id, format, serde_json::to_vec(doc)?, text],
    )?;
    conn.execute("UPDATE pages SET updated_at = ?2 WHERE id = ?1", params![id, now_ms()])?;
    conn.execute("DELETE FROM pages_fts WHERE rowid = (SELECT rowid FROM pages WHERE id = ?1)", [id])?;
    conn.execute(
        "INSERT INTO pages_fts (rowid, title, text, page_id) VALUES ((SELECT rowid FROM pages WHERE id = ?3), ?1, ?2, ?3)",
        params![page.title, text, id],
    )?;
    crate::search::index_props(conn, id)?;
    files::set_page_refs(conn, id, &file_ids)?;
    conn.execute("DELETE FROM page_links WHERE source_id = ?1", [id])?;
    for target in &links {
        conn.execute(
            "INSERT OR IGNORE INTO page_links (source_id, target_id)
             SELECT ?1, id FROM pages WHERE id = ?2",
            params![id, target],
        )?;
    }
    Ok(())
}

/// Données dérivées d'un contenu : texte indexé, fichiers référencés, liens.
pub struct Derived {
    pub text: String,
    pub file_ids: BTreeSet<String>,
    pub links: BTreeSet<String>,
}

/// Refuse un contenu dont la forme ne correspond pas au format (protège le coffre
/// contre un enregistrement corrompu venu de l'interface).
pub fn validate(format: &str, doc: &Value) -> Result<()> {
    let ok = match format {
        FORMAT_EXCALIDRAW => doc.get("elements").is_some_and(Value::is_array),
        FORMAT_MINDMAP => doc.pointer("/root/id").is_some_and(Value::is_string),
        _ => doc.get("type").and_then(Value::as_str) == Some("doc"),
    };
    if ok { Ok(()) } else { Err(AppError::Invalid(format!("Contenu invalide pour le format {format}"))) }
}

pub fn derive(format: &str, doc: &Value) -> Derived {
    match format {
        FORMAT_EXCALIDRAW => Derived {
            text: drawing_text(doc),
            file_ids: drawing_file_ids(doc),
            links: BTreeSet::new(),
        },
        FORMAT_MINDMAP => Derived {
            text: mindmap_text(doc),
            file_ids: BTreeSet::new(),
            links: extract_page_links_mindmap(doc),
        },
        _ => Derived { text: extract_text(doc), file_ids: extract_file_ids(doc), links: extract_page_links(doc) },
    }
}

/// Textes d'un dessin Excalidraw (éléments texte non supprimés), un par ligne.
pub fn drawing_text(doc: &Value) -> String {
    let mut lines = Vec::new();
    for el in doc.get("elements").and_then(Value::as_array).into_iter().flatten() {
        if el.get("isDeleted").and_then(Value::as_bool) == Some(true) {
            continue;
        }
        if let Some(t) = el.get("text").and_then(Value::as_str) {
            if !t.trim().is_empty() {
                lines.push(t.trim().to_string());
            }
        }
    }
    lines.join("\n")
}

/// Fichiers du coffre utilisés par les images d'un dessin : `files.<id>.vaultFileId`,
/// limité aux images encore présentes dans la scène.
pub fn drawing_file_ids(doc: &Value) -> BTreeSet<String> {
    let used: BTreeSet<&str> = doc
        .get("elements")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|e| e.get("isDeleted").and_then(Value::as_bool) != Some(true))
        .filter_map(|e| e.get("fileId").and_then(Value::as_str))
        .collect();
    let mut ids = BTreeSet::new();
    if let Some(files) = doc.get("files").and_then(Value::as_object) {
        for (k, f) in files {
            if !used.contains(k.as_str()) {
                continue;
            }
            if let Some(v) = f.get("vaultFileId").and_then(Value::as_str) {
                ids.insert(v.to_string());
            }
        }
    }
    ids
}

/// Texte d'une carte mentale : un nœud par ligne, indenté selon sa profondeur.
pub fn mindmap_text(doc: &Value) -> String {
    fn walk(n: &Value, depth: usize, out: &mut Vec<String>) {
        let t = n.get("text").and_then(Value::as_str).unwrap_or("").trim();
        if !t.is_empty() {
            out.push(format!("{}{}", "  ".repeat(depth), t));
        }
        for c in n.get("children").and_then(Value::as_array).into_iter().flatten() {
            walk(c, depth + 1, out);
        }
    }
    let mut out = Vec::new();
    if let Some(root) = doc.get("root") {
        walk(root, 0, &mut out);
    }
    out.join("\n")
}

fn extract_page_links_mindmap(doc: &Value) -> BTreeSet<String> {
    fn walk(n: &Value, out: &mut BTreeSet<String>) {
        if let Some(p) = n.get("pageId").and_then(Value::as_str) {
            if !p.is_empty() {
                out.insert(p.to_string());
            }
        }
        for c in n.get("children").and_then(Value::as_array).into_iter().flatten() {
            walk(c, out);
        }
    }
    let mut out = BTreeSet::new();
    if let Some(root) = doc.get("root") {
        walk(root, &mut out);
    }
    out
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
        // PDF affiché dans la page : son texte (extrait ou reconnu) et les notes des surlignages.
        if ty == "pdfBlock" {
            if let Some(attrs) = node.get("attrs") {
                for a in attrs.get("annotations").and_then(Value::as_array).into_iter().flatten() {
                    if let Some(n) = a.get("note").and_then(Value::as_str).filter(|n| !n.trim().is_empty()) {
                        out.push_str(n.trim());
                        out.push('\n');
                    }
                }
                if let Some(t) = attrs.get("text").and_then(Value::as_str) {
                    out.push_str(t);
                }
            }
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
/// Position (en caractères) de `needle` dans `hay`, sans tenir compte de la casse,
/// entourée de limites de mot.
fn find_word_ci(hay: &str, needle: &str) -> Option<(usize, usize)> {
    let h: Vec<char> = hay.chars().collect();
    let n: Vec<char> = needle.chars().flat_map(char::to_lowercase).collect();
    if n.is_empty() || h.len() < n.len() {
        return None;
    }
    let low: Vec<char> = h.iter().map(|c| c.to_lowercase().next().unwrap_or(*c)).collect();
    (0..=low.len() - n.len()).find(|&i| {
        low[i..i + n.len()] == n[..]
            && (i == 0 || !low[i - 1].is_alphanumeric())
            && (i + n.len() == low.len() || !low[i + n.len()].is_alphanumeric())
    })
    .map(|i| (i, i + n.len()))
}

/// Remplace la première mention en clair de `title` par un lien vers `target`.
/// Ignore le code et les nœuds déjà liés. Renvoie vrai si le document a changé.
pub fn link_first_mention(doc: &mut Value, title: &str, target: &str) -> bool {
    fn walk(node: &mut Value, title: &str, target: &str) -> bool {
        let ty = node.get("type").and_then(Value::as_str).unwrap_or("");
        if ty == "codeBlock" || ty == "pageLink" {
            return false;
        }
        let Some(children) = node.get_mut("content").and_then(Value::as_array_mut) else { return false };
        for i in 0..children.len() {
            let child = &children[i];
            if child.get("type").and_then(Value::as_str) == Some("text") {
                let marks = child.get("marks").and_then(Value::as_array);
                if marks.is_some_and(|m| m.iter().any(|m| matches!(m.get("type").and_then(Value::as_str), Some("code" | "link")))) {
                    continue;
                }
                let text = child.get("text").and_then(Value::as_str).unwrap_or("").to_string();
                if let Some((a, b)) = find_word_ci(&text, title) {
                    let chars: Vec<char> = text.chars().collect();
                    let piece = |s: &[char]| {
                        let mut t = child.clone();
                        t["text"] = Value::String(s.iter().collect());
                        t
                    };
                    let mut repl = Vec::new();
                    if a > 0 {
                        repl.push(piece(&chars[..a]));
                    }
                    repl.push(serde_json::json!({ "type": "pageLink", "attrs": { "pageId": target, "label": title } }));
                    if b < chars.len() {
                        repl.push(piece(&chars[b..]));
                    }
                    children.splice(i..=i, repl);
                    return true;
                }
            } else if walk(&mut children[i], title, target) {
                return true;
            }
        }
        false
    }
    walk(doc, title.trim(), target)
}

/// Transforme la première mention de `target` dans `source` en lien.
pub fn link_mention(conn: &mut Connection, source: &str, target: &str) -> Result<bool> {
    let page = get(conn, source)?;
    if page.is_locked || page.kind != "document" {
        return Err(AppError::Invalid("Seule une page de texte non verrouillée peut être modifiée ainsi".into()));
    }
    let title = get(conn, target)?.title;
    let mut doc = get_content(conn, source)?.data;
    if !link_first_mention(&mut doc, &title, target) {
        return Ok(false);
    }
    save_content(conn, source, &doc)?;
    Ok(true)
}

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
