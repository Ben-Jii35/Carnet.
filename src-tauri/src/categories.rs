//! Catégories (pages, tâches, événements) et propriétés libres des pages (V8).

use crate::databases;
use crate::error::{AppError, Result};
use crate::util::{new_id, now_ms};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

// Même palette que `LOOK_COLORS` (src/components/categories/look.ts).
const COLORS: [&str; 12] = [
    "#d9730d", "#2f7fc1", "#448361", "#9065b0", "#c14c8a", "#c94335", "#c29a0c", "#1f8f8f", "#5b64c8", "#9a6b4f", "#6f8a2b", "#787774",
];
/// À partir de ce nombre de catégories, le coffre a déjà son classement : on n'en ajoute pas d'office.
const OWN_CATEGORIES: i64 = 3;
pub const PROPERTY_TYPES: [&str; 6] = ["text", "number", "date", "checkbox", "url", "select"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ItemType {
    Page,
    Task,
    Event,
}

impl ItemType {
    pub fn as_str(self) -> &'static str {
        match self {
            ItemType::Page => "page",
            ItemType::Task => "task",
            ItemType::Event => "event",
        }
    }
    fn table(self) -> &'static str {
        match self {
            ItemType::Page => "pages",
            ItemType::Task => "tasks",
            ItemType::Event => "events",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: String,
    pub name: String,
    pub color: String,
    /// `None` : icône déduite du nom par l'interface.
    pub icon: Option<String>,
    pub pages: i64,
    pub tasks: i64,
    pub events: i64,
}

fn check_color(c: &str) -> Result<()> {
    let ok = c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|x| x.is_ascii_hexdigit());
    if ok { Ok(()) } else { Err(AppError::Invalid("Couleur invalide.".into())) }
}

/// L'icône est un nom de la liste de l'interface ; on vérifie seulement sa forme.
fn check_icon(icon: Option<&str>) -> Result<()> {
    let ok = icon.is_none_or(|i| !i.is_empty() && i.len() <= 40 && i.chars().all(|c| c.is_ascii_alphanumeric()));
    if ok { Ok(()) } else { Err(AppError::Invalid("Icône invalide.".into())) }
}

/// Couleur automatique : la moins utilisée de la palette, dans l'ordre.
fn auto_color(conn: &Connection) -> Result<String> {
    let mut st = conn.prepare("SELECT color FROM categories")?;
    let used = st.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?;
    let count = |c: &str| used.iter().filter(|u| u.eq_ignore_ascii_case(c)).count();
    Ok(COLORS.iter().min_by_key(|c| count(c)).unwrap_or(&COLORS[0]).to_string())
}

fn clean_name(name: &str) -> Result<String> {
    let n = name.trim();
    if n.is_empty() {
        return Err(AppError::Invalid("Le nom est vide.".into()));
    }
    if n.chars().count() > 60 {
        return Err(AppError::Invalid("Nom trop long (60 caractères au plus).".into()));
    }
    Ok(n.to_string())
}

fn name_taken(e: rusqlite::Error, what: &str) -> AppError {
    match &e {
        rusqlite::Error::SqliteFailure(f, _) if f.code == rusqlite::ErrorCode::ConstraintViolation => {
            AppError::Invalid(format!("{what} de ce nom existe déjà."))
        }
        _ => AppError::Db(e),
    }
}

pub fn list(conn: &Connection) -> Result<Vec<Category>> {
    // Les pages à la corbeille ne comptent pas.
    let mut st = conn.prepare(
        "SELECT c.id, c.name, c.color, c.icon,
           (SELECT COUNT(*) FROM item_categories i JOIN pages p ON p.id = i.item_id
              WHERE i.category_id = c.id AND i.item_type = 'page' AND p.trashed_at IS NULL),
           (SELECT COUNT(*) FROM item_categories i WHERE i.category_id = c.id AND i.item_type = 'task'),
           (SELECT COUNT(*) FROM item_categories i WHERE i.category_id = c.id AND i.item_type = 'event')
         FROM categories c ORDER BY c.position",
    )?;
    let rows = st
        .query_map([], |r| {
            Ok(Category { id: r.get(0)?, name: r.get(1)?, color: r.get(2)?, icon: r.get(3)?, pages: r.get(4)?, tasks: r.get(5)?, events: r.get(6)? })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn get(conn: &Connection, id: &str) -> Result<Category> {
    list(conn)?.into_iter().find(|c| c.id == id).ok_or_else(|| AppError::NotFound("catégorie".into()))
}

pub fn create(conn: &Connection, name: &str, color: Option<&str>, icon: Option<&str>) -> Result<Category> {
    let name = clean_name(name)?;
    let color = match color {
        Some(c) => c.to_string(),
        None => auto_color(conn)?,
    };
    check_color(&color)?;
    check_icon(icon)?;
    let id = new_id();
    conn.execute(
        "INSERT INTO categories (id, name, color, icon, position, created_at)
         VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(position), 0) + 1 FROM categories), ?5)",
        params![id, name, color, icon, now_ms()],
    )
    .map_err(|e| name_taken(e, "Une catégorie"))?;
    get(conn, &id)
}

/// Retrouve une catégorie par son nom (sans tenir compte de la casse) ou la crée.
pub fn ensure(conn: &Connection, name: &str) -> Result<String> {
    let name = clean_name(name)?;
    if let Some(id) = conn
        .query_row("SELECT id FROM categories WHERE name = ?1 COLLATE NOCASE", [&name], |r| r.get::<_, String>(0))
        .optional()?
    {
        return Ok(id);
    }
    Ok(create(conn, &name, None, None)?.id)
}

pub fn update(conn: &Connection, id: &str, name: &str, color: &str, icon: Option<&str>) -> Result<Category> {
    let name = clean_name(name)?;
    check_color(color)?;
    check_icon(icon)?;
    let n = conn
        .execute("UPDATE categories SET name = ?2, color = ?3, icon = ?4 WHERE id = ?1", params![id, name, color, icon])
        .map_err(|e| name_taken(e, "Une catégorie"))?;
    if n == 0 {
        return Err(AppError::NotFound("catégorie".into()));
    }
    get(conn, id)
}

pub fn delete(conn: &Connection, id: &str) -> Result<()> {
    conn.execute("DELETE FROM categories WHERE id = ?1", [id])?;
    Ok(())
}

fn check_item(conn: &Connection, t: ItemType, id: &str) -> Result<()> {
    let ok = conn
        .query_row(&format!("SELECT 1 FROM {} WHERE id = ?1", t.table()), [id], |_| Ok(()))
        .optional()?
        .is_some();
    if ok { Ok(()) } else { Err(AppError::NotFound(t.as_str().into())) }
}

/// Remplace les catégories d'un élément.
pub fn set_item(conn: &mut Connection, t: ItemType, item_id: &str, ids: &[String]) -> Result<()> {
    check_item(conn, t, item_id)?;
    let tx = conn.transaction()?;
    set_item_in(&tx, t, item_id, ids)?;
    tx.commit()?;
    Ok(())
}

pub(crate) fn set_item_in(conn: &Connection, t: ItemType, item_id: &str, ids: &[String]) -> Result<()> {
    conn.execute("DELETE FROM item_categories WHERE item_type = ?1 AND item_id = ?2", params![t.as_str(), item_id])?;
    for c in ids {
        let n = conn.execute(
            "INSERT OR IGNORE INTO item_categories (category_id, item_type, item_id)
             SELECT id, ?2, ?3 FROM categories WHERE id = ?1",
            params![c, t.as_str(), item_id],
        )?;
        if n == 0 && !conn.query_row("SELECT 1 FROM categories WHERE id = ?1", [c], |_| Ok(())).optional()?.is_some() {
            return Err(AppError::NotFound("catégorie".into()));
        }
    }
    Ok(())
}

/// Catégories de tous les éléments d'un type : id de l'élément → ids de catégories.
pub fn assignments(conn: &Connection, t: ItemType) -> Result<HashMap<String, Vec<String>>> {
    let mut st = conn.prepare(
        "SELECT i.item_id, i.category_id FROM item_categories i JOIN categories c ON c.id = i.category_id
         WHERE i.item_type = ?1 ORDER BY c.position",
    )?;
    let mut out: HashMap<String, Vec<String>> = HashMap::new();
    for r in st.query_map([t.as_str()], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
        let (item, cat) = r?;
        out.entry(item).or_default().push(cat);
    }
    Ok(out)
}

/// Noms des catégories d'un élément (pour l'export iCalendar).
pub fn names_of(conn: &Connection, t: ItemType, item_id: &str) -> Result<Vec<String>> {
    let mut st = conn.prepare(
        "SELECT c.name FROM item_categories i JOIN categories c ON c.id = i.category_id
         WHERE i.item_type = ?1 AND i.item_id = ?2 ORDER BY c.position",
    )?;
    let rows = st.query_map(params![t.as_str(), item_id], |r| r.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?;
    Ok(rows)
}

/// Ajoute des catégories par leur nom (créées au besoin), sans retirer les autres.
pub fn add_by_names(conn: &Connection, t: ItemType, item_id: &str, names: &[String]) -> Result<()> {
    for n in names {
        if n.trim().is_empty() {
            continue;
        }
        let id = ensure(conn, n)?;
        conn.execute(
            "INSERT OR IGNORE INTO item_categories (category_id, item_type, item_id) VALUES (?1, ?2, ?3)",
            params![id, t.as_str(), item_id],
        )?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Propriétés libres des pages

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageProperty {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub options: Value,
    pub used: i64,
    /// Choix absents d'une colonne du même nom dans une base de données.
    pub missing: Vec<String>,
}

pub fn properties(conn: &Connection) -> Result<Vec<PageProperty>> {
    let mut st = conn.prepare(
        "SELECT p.id, p.name, p.type, p.options,
           (SELECT COUNT(*) FROM page_property_values v WHERE v.property_id = p.id)
         FROM page_properties p ORDER BY p.position",
    )?;
    let rows = st
        .query_map([], |r| {
            let opts: String = r.get(3)?;
            Ok(PageProperty {
                id: r.get(0)?,
                name: r.get(1)?,
                kind: r.get(2)?,
                options: serde_json::from_str(&opts).unwrap_or(Value::Object(Default::default())),
                used: r.get(4)?,
                missing: vec![],
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let columns = databases::choice_columns(conn)?;
    Ok(rows
        .into_iter()
        .map(|p| {
            let missing = if p.kind == "select" { databases::missing_choices(&columns, &p.name, &p.options) } else { vec![] };
            PageProperty { missing, ..p }
        })
        .collect())
}

fn property(conn: &Connection, id: &str) -> Result<PageProperty> {
    properties(conn)?.into_iter().find(|p| p.id == id).ok_or_else(|| AppError::NotFound("propriété".into()))
}

fn check_kind(kind: &str) -> Result<()> {
    if PROPERTY_TYPES.contains(&kind) { Ok(()) } else { Err(AppError::Invalid(format!("Type de propriété inconnu : {kind}"))) }
}

pub fn property_create(conn: &Connection, name: &str, kind: &str, options: &Value) -> Result<PageProperty> {
    let name = clean_name(name)?;
    check_kind(kind)?;
    let id = new_id();
    conn.execute(
        "INSERT INTO page_properties (id, name, type, options, position)
         VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(position), 0) + 1 FROM page_properties))",
        params![id, name, kind, options.to_string()],
    )
    .map_err(|e| name_taken(e, "Une propriété"))?;
    property(conn, &id)
}

/// Renomme une propriété ou change ses choix. Changer de type efface les valeurs devenues invalides.
pub fn property_update(conn: &mut Connection, id: &str, name: &str, kind: &str, options: &Value) -> Result<PageProperty> {
    let name = clean_name(name)?;
    check_kind(kind)?;
    let old = property(conn, id)?;
    let tx = conn.transaction()?;
    tx.execute(
        "UPDATE page_properties SET name = ?2, type = ?3, options = ?4 WHERE id = ?1",
        params![id, name, kind, options.to_string()],
    )
    .map_err(|e| name_taken(e, "Une propriété"))?;
    if old.kind != kind {
        let vals: Vec<(String, String)> = {
            let mut st = tx.prepare("SELECT page_id, value FROM page_property_values WHERE property_id = ?1")?;
            let rows = st.query_map([id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
            rows
        };
        for (page, raw) in vals {
            let v: Value = serde_json::from_str(&raw).unwrap_or(Value::Null);
            match convert(&v, kind, options) {
                Some(nv) => tx.execute(
                    "UPDATE page_property_values SET value = ?3 WHERE page_id = ?1 AND property_id = ?2",
                    params![page, id, nv.to_string()],
                )?,
                None => tx.execute("DELETE FROM page_property_values WHERE page_id = ?1 AND property_id = ?2", params![page, id])?,
            };
        }
    }
    if kind == "select" {
        databases::follow_choices(&tx, &name, &old.options, options)?;
    }
    tx.commit()?;
    property(conn, id)
}

/// Ajoute aux bases de données tous les choix qui leur manquent dans leurs colonnes du même nom.
pub fn property_push(conn: &mut Connection, id: &str) -> Result<PageProperty> {
    let p = property(conn, id)?;
    let tx = conn.transaction()?;
    databases::follow_choices(&tx, &p.name, &Value::Null, &p.options)?;
    tx.commit()?;
    property(conn, id)
}

/// Conversion d'une valeur vers un autre type (None : valeur abandonnée).
fn convert(v: &Value, kind: &str, options: &Value) -> Option<Value> {
    let text = match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => if *b { "oui".into() } else { "non".into() },
        _ => return None,
    };
    validate_value(&Value::String(text.clone()), kind, options)
        .ok()
        .or_else(|| text.replace(',', ".").parse::<f64>().ok().map(Value::from).filter(|_| kind == "number"))
}

pub fn property_delete(conn: &Connection, id: &str) -> Result<()> {
    conn.execute("DELETE FROM page_properties WHERE id = ?1", [id])?;
    Ok(())
}

fn validate_value(v: &Value, kind: &str, options: &Value) -> Result<Value> {
    let bad = || AppError::Invalid("Valeur invalide pour cette propriété.".into());
    Ok(match kind {
        "text" => Value::String(v.as_str().ok_or_else(bad)?.chars().take(2000).collect()),
        "number" => Value::from(v.as_f64().filter(|f| f.is_finite()).ok_or_else(bad)?),
        "checkbox" => Value::Bool(v.as_bool().ok_or_else(bad)?),
        "date" => {
            let s = v.as_str().ok_or_else(bad)?;
            chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|_| bad())?;
            Value::String(s.into())
        }
        "url" => {
            let s = v.as_str().ok_or_else(bad)?.trim();
            if !(s.starts_with("https://") || s.starts_with("http://") || s.starts_with("mailto:")) {
                return Err(AppError::Invalid("Le lien doit commencer par https://, http:// ou mailto:".into()));
            }
            Value::String(s.into())
        }
        "select" => {
            let s = v.as_str().ok_or_else(bad)?;
            let ok = options["choices"].as_array().is_some_and(|c| c.iter().any(|x| x["id"].as_str() == Some(s)));
            if !ok {
                return Err(bad());
            }
            Value::String(s.into())
        }
        _ => return Err(bad()),
    })
}

/// Valeurs des propriétés d'une page : id de propriété → valeur.
pub fn page_values(conn: &Connection, page_id: &str) -> Result<HashMap<String, Value>> {
    let mut st = conn.prepare("SELECT property_id, value FROM page_property_values WHERE page_id = ?1")?;
    let mut out = HashMap::new();
    for r in st.query_map([page_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
        let (k, v) = r?;
        out.insert(k, serde_json::from_str(&v).unwrap_or(Value::Null));
    }
    Ok(out)
}

/// Donne une valeur à une propriété d'une page (`null` la retire de la page).
pub fn set_page_value(conn: &Connection, page_id: &str, property_id: &str, value: &Value) -> Result<()> {
    let page = crate::pages::get(conn, page_id)?;
    if page.is_locked {
        return Err(AppError::Invalid("Les propriétés d'une page verrouillée ne se modifient pas.".into()));
    }
    if value.is_null() {
        conn.execute(
            "DELETE FROM page_property_values WHERE page_id = ?1 AND property_id = ?2",
            params![page_id, property_id],
        )?;
        return Ok(());
    }
    let p = property(conn, property_id)?;
    let v = validate_value(value, &p.kind, &p.options)?;
    conn.execute(
        "INSERT INTO page_property_values (page_id, property_id, value) VALUES (?1, ?2, ?3)
         ON CONFLICT (page_id, property_id) DO UPDATE SET value = excluded.value",
        params![page_id, property_id, v.to_string()],
    )?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Catégories et propriétés classiques (statut, priorité…)

/// Les classiques, dans la langue de l'interface qui les envoie.
#[derive(Debug, Clone, Deserialize)]
pub struct Classics {
    pub categories: Vec<ClassicCategory>,
    pub properties: Vec<ClassicProperty>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ClassicCategory {
    pub name: String,
    pub color: String,
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ClassicProperty {
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub options: Value,
}

/// Ajoute les classiques absents, sans modifier ce qui porte déjà le même nom.
/// Hors demande explicite (`force`), un coffre déjà classé ne reçoit que les propriétés.
/// Renvoie le nombre d'ajouts.
pub fn add_classics(conn: &mut Connection, classics: &Classics, force: bool) -> Result<usize> {
    let tx = conn.transaction()?;
    let exists = |table: &str, name: &str| -> Result<bool> {
        let sql = format!("SELECT 1 FROM {table} WHERE name = ?1 COLLATE NOCASE");
        Ok(tx.query_row(&sql, [name.trim()], |_| Ok(())).optional()?.is_some())
    };
    let own: i64 = tx.query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0))?;
    let mut added = 0;
    if force || own < OWN_CATEGORIES {
        for c in &classics.categories {
            if !exists("categories", &c.name)? {
                create(&tx, &c.name, Some(&c.color), c.icon.as_deref())?;
                added += 1;
            }
        }
    }
    for p in &classics.properties {
        if !exists("page_properties", &p.name)? {
            property_create(&tx, &p.name, &p.kind, &p.options)?;
            added += 1;
        }
    }
    tx.commit()?;
    Ok(added)
}
