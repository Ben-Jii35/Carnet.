//! Contenu des pages donné à l'assistant IA, et choix des pages liées à une demande.
//!
//! Chaque sorte de page est écrite avec des numéros (blocs, lignes, idées, formes, lignes de code) : l'interface
//! s'en sert pour appliquer les modifications au bon endroit. Elle refait la même numérotation
//! (`src/components/ai/`), d'où l'ordre fixé ici : celui du stockage.
//!
//! Tout passe par [`ai::page_text`], qui refuse les pages verrouillées. Une fiche verrouillée
//! garde son numéro dans sa base, sans son nom ni ses valeurs.

use crate::ai;
use crate::databases::{self, Database, Property};
use crate::error::{AppError, Result};
use crate::{code, page_blocks, pages};
use rusqlite::{params, Connection};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

/// Pages données à l'IA pour une demande sur tout le carnet, et titres listés en plus.
pub const VAULT_PAGES: usize = 8;
const MAX_TITLES: usize = 300;

/// Une page prête à être montrée au modèle.
pub struct PageView {
    pub title: String,
    pub kind: String,
    /// Texte brut, pour vérifier une sélection.
    pub text: String,
    pub body: String,
}

/// Contenu numéroté d'une page, limité à `max` caractères (coupé entre deux éléments).
pub fn view(conn: &Connection, page_id: &str, max: usize) -> Result<PageView> {
    view_with(conn, page_id, max, None)
}

/// `linked` : contenu d'un dossier de l'ordinateur relié à cette page.
pub fn view_with(conn: &Connection, page_id: &str, max: usize, linked: Option<&Value>) -> Result<PageView> {
    let (title, text) = ai::page_text(conn, page_id)?;
    let kind = pages::get(conn, page_id)?.kind;
    let (parts, sep) = match kind.as_str() {
        "folder" => return Err(AppError::Invalid("Un dossier n'a pas de contenu à donner à l'IA.".into())),
        databases::KIND => (database(conn, &databases::get(conn, page_id)?)?, "\n"),
        pages::KIND_MINDMAP => (mindmap(&pages::get_content(conn, page_id)?.data), "\n"),
        pages::KIND_CODE => (code::numbered(linked.unwrap_or(&pages::get_content(conn, page_id)?.data)), "\n"),
        pages::KIND_DRAWING => (drawing(&pages::get_content(conn, page_id)?.data), "\n"),
        _ => (page_blocks::numbered(&pages::get_content(conn, page_id)?.data), "\n\n"),
    };
    Ok(PageView { title, kind, text, body: fit(&parts, sep, max) })
}

/// Assemble les éléments entiers qui tiennent dans `max` ; le premier est toujours là, coupé au besoin.
fn fit(parts: &[String], sep: &str, max: usize) -> String {
    let mut out = String::new();
    let mut left = max;
    for (i, p) in parts.iter().enumerate() {
        let n = p.chars().count() + sep.len();
        if n > left {
            if i == 0 {
                out.extend(p.chars().take(max));
            }
            out.push_str(&format!("\n[…suite non transmise : {} éléments sur {}…]", parts.len() - i, parts.len()));
            break;
        }
        if i > 0 {
            out.push_str(sep);
        }
        out.push_str(p);
        left -= n;
    }
    out
}

/// Objet JSON sur une ligne, clés dans l'ordre donné (« title » d'abord se lit mieux).
fn object(fields: &[(&str, Value)]) -> String {
    let inner: Vec<String> = fields.iter().map(|(k, v)| format!("{}:{v}", json!(k))).collect();
    format!("{{{}}}", inner.join(","))
}

// ---------- Bases de données ----------

fn choice_name(p: &Property, id: &Value) -> Option<Value> {
    p.options.get("choices")?.as_array()?.iter().find(|c| c.get("id") == Some(id))?.get("name").cloned()
}

/// Titres des pages liées, sans ceux des pages verrouillées.
fn open_titles(conn: &Connection) -> Result<HashMap<String, String>> {
    Ok(pages::list(conn)?.into_iter().filter(|p| !p.is_locked && p.trashed_at.is_none()).map(|p| (p.id, p.title)).collect())
}

/// Valeur telle que le modèle la lit et l'écrit : noms des choix et titres, jamais d'identifiant.
fn readable(p: &Property, v: &Value, titles: &HashMap<String, String>) -> Option<Value> {
    match p.kind.as_str() {
        "select" => choice_name(p, v),
        "multi_select" => Some(v.as_array()?.iter().filter_map(|c| choice_name(p, c)).collect()),
        "relation" => Some(v.as_array()?.iter().filter_map(|id| titles.get(id.as_str()?)).map(|t| json!(t)).collect()),
        "file" => Some(v.as_array()?.iter().filter_map(|f| f.get("name").cloned()).collect()),
        "formula" => None,
        _ => Some(v.clone()),
    }
}

fn database(conn: &Connection, db: &Database) -> Result<Vec<String>> {
    let titles = open_titles(conn)?;
    let mut head = vec!["Colonnes (en plus de \"title\", le nom de la ligne) :".to_string()];
    for p in &db.properties {
        let mut fields = vec![("name", json!(p.name)), ("type", json!(p.kind))];
        if let Some(c) = p.options.get("choices").and_then(Value::as_array) {
            fields.push(("choices", c.iter().filter_map(|c| c.get("name").cloned()).collect()));
        }
        if let Some(e) = p.options.get("expression").filter(|e| !e.is_null()) {
            fields.push(("formula", e.clone()));
        }
        if let Some(f) = p.options.get("format").filter(|f| !f.is_null()) {
            fields.push(("format", f.clone()));
        }
        if let Some(t) = p.options.get("databaseId").and_then(Value::as_str).and_then(|id| titles.get(id)) {
            fields.push(("database", json!(t)));
        }
        head.push(object(&fields));
    }
    head.push("Vues :".into());
    head.extend(db.views.iter().map(|v| view_line(db, v)));
    head.push(format!("Lignes ({}) :", db.rows.len()));
    let mut out = vec![head.join("\n")];
    for (i, r) in db.rows.iter().enumerate() {
        if r.page.is_locked {
            out.push(format!("[{}] (fiche verrouillée)", i + 1));
            continue;
        }
        let mut fields = vec![("title", json!(r.page.title))];
        for p in &db.properties {
            if let Some(v) = r.values.get(&p.id).and_then(|v| readable(p, v, &titles)) {
                fields.push((&p.name, v));
            }
        }
        out.push(format!("[{}] {}", i + 1, object(&fields)));
    }
    Ok(out)
}

/// Une vue, avec les clés acceptées par `op="view"`.
fn view_line(db: &Database, v: &databases::View) -> String {
    let prop = |id: &Value| db.properties.iter().find(|p| Some(p.id.as_str()) == id.as_str());
    let name = |id: &Value| if id == "title" { Some(json!("title")) } else { prop(id).map(|p| json!(p.name)) };
    let list = |key: &str| v.config.get(key).and_then(Value::as_array).cloned().unwrap_or_default();
    let mut fields = vec![("name", json!(v.name)), ("type", json!(v.kind))];
    for (key, label) in [("groupBy", "groupBy"), ("dateProperty", "date"), ("endProperty", "end")] {
        if let Some(n) = v.config.get(key).and_then(name) {
            fields.push((label, n));
        }
    }
    let filters: Vec<Value> = list("filters")
        .iter()
        .filter_map(|f| {
            let id = f.get("propertyId")?;
            let value = f.get("value").cloned().unwrap_or(Value::Null);
            let value = prop(id).and_then(|p| choice_name(p, &value)).unwrap_or(value);
            Some(json!({ "column": name(id)?, "op": f.get("op")?, "value": value }))
        })
        .collect();
    let sorts: Vec<Value> =
        list("sorts").iter().filter_map(|s| Some(json!({ "column": name(s.get("propertyId")?)?, "direction": s.get("direction")? }))).collect();
    let hidden: Vec<Value> = list("hidden").iter().filter_map(name).collect();
    for (label, items) in [("filters", filters), ("sorts", sorts), ("hidden", hidden)] {
        if !items.is_empty() {
            fields.push((label, Value::Array(items)));
        }
    }
    if v.config.get("match").and_then(Value::as_str) == Some("any") {
        fields.push(("match", json!("any")));
    }
    if let Some(t) = v.config.get("totals").and_then(Value::as_object).filter(|t| !t.is_empty()) {
        let named: serde_json::Map<String, Value> =
            t.iter().filter_map(|(id, k)| Some((name(&json!(id))?.as_str()?.to_string(), k.clone()))).collect();
        fields.push(("totals", Value::Object(named)));
    }
    object(&fields)
}

// ---------- Cartes mentales ----------

/// Une idée par ligne, numérotée dans l'ordre de lecture (parent puis enfants) ; [1] est le centre.
fn mindmap(doc: &Value) -> Vec<String> {
    fn walk(n: &Value, depth: usize, out: &mut Vec<String>) {
        let text = n.get("text").and_then(Value::as_str).unwrap_or("").split_whitespace().collect::<Vec<_>>().join(" ");
        let color = n.get("color").and_then(Value::as_str).map(|c| format!(" (couleur {c})")).unwrap_or_default();
        out.push(format!("{}[{}] {text}{color}", "  ".repeat(depth), out.len() + 1));
        for c in n.get("children").and_then(Value::as_array).into_iter().flatten() {
            walk(c, depth + 1, out);
        }
    }
    let mut out = Vec::new();
    if let Some(root) = doc.get("root") {
        walk(root, 0, &mut out);
    }
    out
}

// ---------- Dessins ----------

/// Une forme par ligne. Le texte écrit dans une forme ou sur une flèche fait partie d'elle.
fn drawing(doc: &Value) -> Vec<String> {
    let all: Vec<&Value> = doc
        .get("elements")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|e| e.get("isDeleted").and_then(Value::as_bool) != Some(true))
        .collect();
    let ids: HashSet<&str> = all.iter().filter_map(|e| e.get("id")?.as_str()).collect();
    let owner = |e: &Value| {
        let id = e.get("containerId").and_then(Value::as_str).filter(|id| ids.contains(id))?;
        (e.get("type")? == "text").then(|| id.to_string())
    };
    let labels: HashMap<String, &Value> = all.iter().filter_map(|e| Some((owner(e)?, *e))).collect();
    let shapes: Vec<&Value> = all.iter().copied().filter(|e| owner(e).is_none()).collect();
    let number: HashMap<&str, usize> = shapes.iter().enumerate().filter_map(|(i, e)| Some((e.get("id")?.as_str()?, i + 1))).collect();
    if shapes.is_empty() {
        return vec!["(dessin vide)".into()];
    }
    let num = |e: &Value, key: &str| e.get(key).and_then(Value::as_f64).unwrap_or(0.0).round();
    let int = |v: f64| json!(v as i64);
    let text = |e: &Value| e.get("originalText").or_else(|| e.get("text")).filter(|t| t.as_str().is_some_and(|t| !t.trim().is_empty())).cloned();
    shapes
        .iter()
        .enumerate()
        .map(|(i, e)| {
            let kind = e.get("type").and_then(Value::as_str).unwrap_or("");
            let mut f = vec![("type", json!(kind))];
            let (x, y) = (num(e, "x"), num(e, "y"));
            if kind == "arrow" || kind == "line" {
                let bound = |key: &str| e.pointer(&format!("/{key}/elementId")).and_then(Value::as_str).and_then(|id| number.get(id));
                let end = |axis: usize| e.get("points").and_then(Value::as_array).and_then(|p| p.last()?.get(axis)?.as_f64()).unwrap_or(0.0).round();
                match bound("startBinding") {
                    Some(n) => f.push(("from", json!(n))),
                    None => f.extend([("x", int(x)), ("y", int(y))]),
                }
                match bound("endBinding") {
                    Some(n) => f.push(("to", json!(n))),
                    None => f.extend([("x2", int(x + end(0))), ("y2", int(y + end(1)))]),
                }
            } else {
                f.extend([("x", int(x)), ("y", int(y)), ("width", int(num(e, "width"))), ("height", int(num(e, "height")))]);
            }
            if let Some(t) = e.get("id").and_then(Value::as_str).and_then(|id| labels.get(id)).and_then(|l| text(l)).or_else(|| text(e)) {
                f.push(("text", t));
            }
            for (key, label, usual) in [("backgroundColor", "background", "transparent"), ("strokeColor", "stroke", "#1e1e1e")] {
                if let Some(c) = e.get(key).and_then(Value::as_str).filter(|c| *c != usual) {
                    f.push((label, json!(c)));
                }
            }
            format!("[{}] {}", i + 1, object(&f))
        })
        .collect()
}

// ---------- Tout le carnet ----------

const STOPWORDS: &[&str] = &[
    "les", "des", "une", "est", "que", "qui", "quoi", "dans", "pour", "par", "sur", "avec", "pas", "plus", "mes", "mon",
    "ma", "tes", "ton", "ses", "son", "leur", "leurs", "nous", "vous", "ils", "elles", "cette", "ces", "comment",
    "quel", "quelle", "quels", "quelles", "était", "sont", "ont", "the", "and", "what", "how", "aux", "faut",
    "page", "pages", "note", "notes", "carnet",
];

const OPEN: &str = "p.trashed_at IS NULL AND p.is_locked = 0 AND p.is_template = 0 AND p.kind <> 'folder'";

/// Pages à montrer au modèle pour `query`, la page affichée d'abord. Une fiche trouvée par ses
/// colonnes amène sa base. Sans rien de proche, les pages modifiées en dernier.
pub fn relevant(conn: &Connection, query: &str, current: Option<&str>) -> Result<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    let mut add = |id: String| {
        if out.len() < VAULT_PAGES && !out.contains(&id) {
            out.push(id);
        }
    };
    if let Some(id) = current {
        if conn.query_row(&format!("SELECT COUNT(*) FROM pages p WHERE p.id = ?1 AND {OPEN}"), [id], |r| r.get::<_, i64>(0))? > 0 {
            add(id.to_string());
        }
    }
    let terms: Vec<String> = query
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| t.chars().count() >= 3 && !STOPWORDS.contains(&t.to_lowercase().as_str()))
        .map(|t| format!("\"{t}\"*"))
        .collect();
    let mut found = false;
    if !terms.is_empty() {
        let mut stmt = conn.prepare(&format!(
            "SELECT p.id, b.id FROM pages_fts f
             JOIN pages p ON p.id = f.page_id
             LEFT JOIN pages b ON b.id = p.parent_id AND b.kind = 'database' AND b.is_locked = 0
               AND b.is_template = 0 AND b.trashed_at IS NULL
             WHERE pages_fts MATCH ?1 AND {OPEN}
             ORDER BY bm25(pages_fts, 10.0, 1.0, 0.0, 2.0) LIMIT ?2"
        ))?;
        let rows = stmt.query_map(params![terms.join(" OR "), 3 * VAULT_PAGES as i64], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)))?;
        for r in rows {
            let (page, base) = r?;
            found = true;
            // La base donne les colonnes de la fiche, la fiche donne son texte.
            if let Some(b) = base {
                add(b);
                let written: bool = conn.query_row("SELECT TRIM(text) <> '' FROM page_content WHERE page_id = ?1", [&page], |r| r.get(0))?;
                if !written {
                    continue;
                }
            }
            add(page);
        }
    }
    if !found {
        let mut stmt = conn.prepare(&format!("SELECT p.id FROM pages p WHERE {OPEN} ORDER BY p.updated_at DESC LIMIT ?1"))?;
        for id in stmt.query_map([VAULT_PAGES as i64], |r| r.get::<_, String>(0))? {
            add(id?);
        }
    }
    Ok(out)
}

/// Titres des pages du carnet, les plus récentes d'abord, pour que le modèle sache ce qui existe.
pub fn titles(conn: &Connection) -> Result<Vec<String>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT p.title FROM pages p LEFT JOIN pages b ON b.id = p.parent_id
         WHERE {OPEN} AND TRIM(p.title) <> '' AND COALESCE(b.kind, '') <> 'database'
         ORDER BY p.updated_at DESC LIMIT ?1"
    ))?;
    let rows = stmt.query_map([MAX_TITLES as i64], |r| r.get(0))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}
