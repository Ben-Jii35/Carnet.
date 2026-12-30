//! Bases de données façon Notion. Une base est une page `kind = "database"`, ses lignes
//! sont ses pages enfants (chaque ligne s'ouvre comme une page normale). Les propriétés,
//! valeurs et vues sont stockées en JSON ; filtres, tris, groupes et formules sont
//! évalués côté interface.

use crate::error::{AppError, Result};
use crate::pages::{self, PageMeta};
use crate::search;
use crate::util::{new_id, now_ms};
use crate::versions;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeSet, HashMap};

pub const KIND: &str = "database";
/// `reverse` : les fiches qui pointent vers celle-ci par une relation. `rollup` : calcul sur les fiches liées.
/// Ces deux-là, comme `formula`, `created` et `modified`, n'ont pas de valeur enregistrée.
pub const PROPERTY_TYPES: &[&str] = &[
    "text", "number", "date", "select", "multi_select", "checkbox", "url", "relation", "reverse", "rollup", "formula", "file",
    "created", "modified",
];
pub const VIEW_TYPES: &[&str] = &["table", "board", "list", "gallery", "calendar", "timeline", "chart"];
/// Colonne de fichiers : `[{ "fileId", "name", "mime" }]`.
const FILE: &str = "file";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Property {
    pub id: String,
    pub database_id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub options: Value,
    pub position: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub id: String,
    pub database_id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub config: Value,
    pub position: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    pub page: PageMeta,
    /// propriété → valeur JSON
    pub values: HashMap<String, Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Database {
    pub page: PageMeta,
    pub properties: Vec<Property>,
    pub views: Vec<View>,
    pub rows: Vec<Row>,
    /// Modèles de fiche de la base (`rows` ne les contient pas).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub templates: Vec<PageMeta>,
    /// Bases dont les colonnes `reverse` et `rollup` ont besoin, sans leurs vues ni leurs propres liens.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub linked: Vec<Database>,
}

fn check_db(conn: &Connection, id: &str) -> Result<PageMeta> {
    let p = pages::get(conn, id)?;
    if p.kind != KIND {
        return Err(AppError::Invalid("Cette page n'est pas une base de données".into()));
    }
    Ok(p)
}

/// Crée une base avec une propriété « Statut », une « Date » et une vue Tableau.
pub fn create(conn: &mut Connection, parent_id: Option<&str>, title: &str) -> Result<Database> {
    let tx = conn.transaction()?;
    let page = pages::create(&tx, parent_id, title, KIND)?;
    // Les choix du « Statut » des paramètres s'il existe, sinon les trois habituels.
    let mut status = status_choices(&tx)?;
    if status.is_empty() {
        status = [("À faire", "gray"), ("En cours", "blue"), ("Terminé", "green")].map(|(n, c)| choice(n, c)).to_vec();
    }
    let status_opts = serde_json::json!({ "choices": status });
    insert_property(&tx, &page.id, "Statut", "select", &status_opts)?;
    insert_property(&tx, &page.id, "Date", "date", &serde_json::json!({}))?;
    insert_view(&tx, &page.id, "Tableau", "table", &serde_json::json!({}))?;
    tx.commit()?;
    get(conn, &page.id)
}

fn choice(name: &str, color: &str) -> Value {
    serde_json::json!({ "id": new_id(), "name": name, "color": color })
}

fn status_choices(conn: &Connection) -> Result<Vec<Value>> {
    let options: Option<String> = conn
        .query_row("SELECT options FROM page_properties WHERE name = 'Statut' COLLATE NOCASE AND type = 'select'", [], |r| r.get(0))
        .optional()?;
    let options: Value = options.and_then(|o| serde_json::from_str(&o).ok()).unwrap_or(Value::Null);
    Ok(choices(&options).iter().map(|c| choice(text(c, "name"), text(c, "color"))).collect())
}

fn choices(options: &Value) -> &[Value] {
    options["choices"].as_array().map_or(&[], Vec::as_slice)
}

fn text<'a>(c: &'a Value, key: &str) -> &'a str {
    c[key].as_str().unwrap_or_default()
}

fn same_name(a: &str, b: &str) -> bool {
    a.trim().to_lowercase() == b.trim().to_lowercase()
}

/// Colonnes à choix de toutes les bases, hors corbeille.
pub fn choice_columns(conn: &Connection) -> Result<Vec<Property>> {
    let mut stmt = conn.prepare(
        "SELECT DISTINCT d.database_id FROM db_properties d JOIN pages p ON p.id = d.database_id
         WHERE d.type IN ('select', 'multi_select') AND p.trashed_at IS NULL",
    )?;
    let dbs = stmt.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    let mut out = vec![];
    for db in dbs {
        out.extend(properties(conn, &db)?.into_iter().filter(|p| matches!(p.kind.as_str(), "select" | "multi_select")));
    }
    Ok(out)
}

/// Choix de `options` absents d'au moins une colonne du même nom.
pub fn missing_choices(columns: &[Property], name: &str, options: &Value) -> Vec<String> {
    let columns: Vec<_> = columns.iter().filter(|p| same_name(&p.name, name)).collect();
    choices(options)
        .iter()
        .map(|c| text(c, "name"))
        .filter(|n| columns.iter().any(|p| !choices(&p.options).iter().any(|x| same_name(text(x, "name"), n))))
        .map(String::from)
        .collect()
}

/// Reporte un changement de choix (`old` → `new`) dans les colonnes du même nom. Rien n'est jamais retiré :
/// une fiche peut utiliser le choix. Une couleur changée dans la base est respectée.
pub fn follow_choices(conn: &Connection, name: &str, old: &Value, new: &Value) -> Result<()> {
    for p in choice_columns(conn)?.into_iter().filter(|p| same_name(&p.name, name)) {
        let mut list = choices(&p.options).to_vec();
        for c in choices(new) {
            let (name, color) = (text(c, "name"), text(c, "color"));
            let taken = list.iter().any(|x| same_name(text(x, "name"), name));
            let Some(before) = choices(old).iter().find(|o| o["id"] == c["id"]) else {
                if !taken {
                    list.push(choice(name, color));
                }
                continue;
            };
            if before == c {
                continue;
            }
            let Some(own) = list.iter_mut().find(|x| same_name(text(x, "name"), text(before, "name"))) else { continue };
            if !taken || same_name(text(before, "name"), name) {
                own["name"] = name.into();
            }
            if own["color"] == before["color"] {
                own["color"] = color.into();
            }
        }
        if list != choices(&p.options) {
            let mut options = p.options.clone();
            options["choices"] = list.into();
            update_property(conn, &p.id, &p.name, &p.kind, &options)?;
        }
    }
    Ok(())
}

fn next_pos(conn: &Connection, table: &str, db: &str) -> Result<f64> {
    let max: Option<f64> =
        conn.query_row(&format!("SELECT MAX(position) FROM {table} WHERE database_id = ?1"), [db], |r| r.get(0))?;
    Ok(max.map(|m| m + 1.0).unwrap_or(1.0))
}

fn insert_property(conn: &Connection, db: &str, name: &str, kind: &str, options: &Value) -> Result<Property> {
    if !PROPERTY_TYPES.contains(&kind) {
        return Err(AppError::Invalid(format!("Type de propriété inconnu : {kind}")));
    }
    let p = Property {
        id: new_id(),
        database_id: db.into(),
        name: name.into(),
        kind: kind.into(),
        options: options.clone(),
        position: next_pos(conn, "db_properties", db)?,
    };
    conn.execute(
        "INSERT INTO db_properties (id, database_id, name, type, options, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![p.id, p.database_id, p.name, p.kind, p.options.to_string(), p.position],
    )?;
    Ok(p)
}

fn insert_view(conn: &Connection, db: &str, name: &str, kind: &str, config: &Value) -> Result<View> {
    if !VIEW_TYPES.contains(&kind) {
        return Err(AppError::Invalid(format!("Type de vue inconnu : {kind}")));
    }
    let v = View {
        id: new_id(),
        database_id: db.into(),
        name: name.into(),
        kind: kind.into(),
        config: config.clone(),
        position: next_pos(conn, "db_views", db)?,
    };
    conn.execute(
        "INSERT INTO db_views (id, database_id, name, type, config, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![v.id, v.database_id, v.name, v.kind, v.config.to_string(), v.position],
    )?;
    Ok(v)
}

pub fn properties(conn: &Connection, db: &str) -> Result<Vec<Property>> {
    let mut stmt = conn.prepare(
        "SELECT id, database_id, name, type, options, position FROM db_properties WHERE database_id = ?1 ORDER BY position",
    )?;
    let rows = stmt.query_map([db], |r| {
        Ok(Property {
            id: r.get(0)?,
            database_id: r.get(1)?,
            name: r.get(2)?,
            kind: r.get(3)?,
            options: serde_json::from_str(&r.get::<_, String>(4)?).unwrap_or(Value::Null),
            position: r.get(5)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn views(conn: &Connection, db: &str) -> Result<Vec<View>> {
    let mut stmt = conn.prepare(
        "SELECT id, database_id, name, type, config, position FROM db_views WHERE database_id = ?1 ORDER BY position",
    )?;
    let rows = stmt.query_map([db], |r| {
        Ok(View {
            id: r.get(0)?,
            database_id: r.get(1)?,
            name: r.get(2)?,
            kind: r.get(3)?,
            config: serde_json::from_str(&r.get::<_, String>(4)?).unwrap_or(Value::Null),
            position: r.get(5)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Fiches vivantes de la base, sans ses modèles de fiche.
pub fn rows(conn: &Connection, db: &str) -> Result<Vec<Row>> {
    children(conn, db, false)
}

/// Modèles de fiche de la base, avec leurs valeurs.
pub fn templates(conn: &Connection, db: &str) -> Result<Vec<Row>> {
    children(conn, db, true)
}

fn children(conn: &Connection, db: &str, template: bool) -> Result<Vec<Row>> {
    let children: Vec<PageMeta> = pages::list(conn)?
        .into_iter()
        .filter(|p| p.parent_id.as_deref() == Some(db) && p.trashed_at.is_none() && p.is_template == template)
        .collect();
    let mut stmt = conn.prepare(
        "SELECT v.page_id, v.property_id, v.value FROM db_values v
         JOIN pages p ON p.id = v.page_id WHERE p.parent_id = ?1",
    )?;
    let mut values: HashMap<String, HashMap<String, Value>> = HashMap::new();
    for r in stmt.query_map([db], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)))? {
        let (page, prop, val) = r?;
        values.entry(page).or_default().insert(prop, serde_json::from_str(&val).unwrap_or(Value::Null));
    }
    Ok(children
        .into_iter()
        .map(|p| {
            let v = values.remove(&p.id).unwrap_or_default();
            Row { page: p, values: v }
        })
        .collect())
}

pub fn get(conn: &Connection, id: &str) -> Result<Database> {
    let page = check_db(conn, id)?;
    let properties = properties(conn, id)?;
    Ok(Database {
        linked: linked(conn, id, &properties)?,
        templates: templates(conn, id)?.into_iter().map(|r| r.page).collect(),
        views: views(conn, id)?,
        rows: rows(conn, id)?,
        properties,
        page,
    })
}

/// Bases à lire pour calculer les colonnes `reverse` et `rollup`. Une base disparue est ignorée.
pub fn linked(conn: &Connection, id: &str, properties: &[Property]) -> Result<Vec<Database>> {
    let target = |p: &Property| p.options["databaseId"].as_str().map(String::from);
    let mut ids = BTreeSet::new();
    for p in properties {
        match p.kind.as_str() {
            "reverse" => ids.extend(target(p)),
            "rollup" => ids.extend(properties.iter().find(|r| Some(r.id.as_str()) == p.options["relationId"].as_str()).and_then(target)),
            _ => {}
        }
    }
    ids.remove(id);
    let mut out = vec![];
    for id in ids {
        let Some(page) = check_db(conn, &id).ok().filter(|p| p.trashed_at.is_none()) else { continue };
        out.push(Database { properties: self::properties(conn, &id)?, rows: rows(conn, &id)?, page, views: vec![], templates: vec![], linked: vec![] });
    }
    Ok(out)
}

/// Fichiers des colonnes « Fichier » d'une fiche : ils comptent comme ceux de sa page.
pub fn value_files(conn: &Connection, page_id: &str) -> Result<BTreeSet<String>> {
    let mut stmt = conn.prepare_cached(
        "SELECT json_extract(e.value, '$.fileId') FROM db_values v
         JOIN db_properties p ON p.id = v.property_id AND p.type = 'file', json_each(v.value) e
         WHERE v.page_id = ?1 AND json_extract(e.value, '$.fileId') IS NOT NULL",
    )?;
    let ids = stmt.query_map([page_id], |r| r.get(0))?;
    Ok(ids.collect::<rusqlite::Result<_>>()?)
}

/// Une colonne « Fichier » a changé : recompte les fichiers de ces fiches.
fn recount_files(conn: &Connection, rows: &[String]) -> Result<()> {
    rows.iter().try_for_each(|r| pages::refresh_refs(conn, r))
}

/// Date d'une fiche, pour l'afficher dans le calendrier et l'accueil.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RowDate {
    pub page_id: String,
    pub title: String,
    pub database_id: String,
    pub database_title: String,
    pub property_id: String,
    pub property_name: String,
    /// `AAAA-MM-JJ`.
    pub date: String,
}

/// Dates des fiches comprises dans [from, to[ (jours `AAAA-MM-JJ`), hors corbeille et modèles.
pub fn dates(conn: &Connection, from: &str, to: &str) -> Result<Vec<RowDate>> {
    let mut stmt = conn.prepare(
        "SELECT p.id, p.title, d.id, d.title, pr.id, pr.name, substr(json_extract(v.value, '$'), 1, 10) AS day
         FROM db_properties pr
         JOIN pages d ON d.id = pr.database_id AND d.trashed_at IS NULL AND d.is_template = 0
         JOIN db_values v ON v.property_id = pr.id
         JOIN pages p ON p.id = v.page_id AND p.parent_id = d.id AND p.trashed_at IS NULL AND p.is_template = 0
         WHERE pr.type = 'date' AND day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND day >= ?1 AND day < ?2
         ORDER BY day, d.title, p.position",
    )?;
    let rows = stmt.query_map([from, to], |r| {
        Ok(RowDate {
            page_id: r.get(0)?,
            title: r.get(1)?,
            database_id: r.get(2)?,
            database_title: r.get(3)?,
            property_id: r.get(4)?,
            property_name: r.get(5)?,
            date: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Colonnes de type date de toutes les bases, hors corbeille.
pub fn date_columns(conn: &Connection) -> Result<Vec<Property>> {
    let mut stmt = conn.prepare(
        "SELECT pr.id, pr.database_id, pr.name, pr.position FROM db_properties pr
         JOIN pages d ON d.id = pr.database_id AND d.trashed_at IS NULL AND d.is_template = 0
         WHERE pr.type = 'date' AND d.is_locked = 0 ORDER BY d.title COLLATE NOCASE, pr.position",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Property {
            id: r.get(0)?,
            database_id: r.get(1)?,
            name: r.get(2)?,
            kind: "date".into(),
            options: Value::Null,
            position: r.get(3)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn add_property(conn: &Connection, db: &str, name: &str, kind: &str, options: &Value) -> Result<Property> {
    check_db(conn, db)?;
    versions::snapshot_database(conn, db, false)?;
    insert_property(conn, db, name, kind, options)
}

/// Garde l'état de la base avant de toucher à cette colonne.
fn remember(conn: &Connection, property_id: &str) -> Result<()> {
    let base: Option<String> =
        conn.query_row("SELECT database_id FROM db_properties WHERE id = ?1", [property_id], |r| r.get(0)).optional()?;
    base.map_or(Ok(()), |id| versions::snapshot_database(conn, &id, false))
}

/// Met à jour nom, type et options. Changer de type efface les valeurs incompatibles.
pub fn update_property(conn: &Connection, id: &str, name: &str, kind: &str, options: &Value) -> Result<()> {
    remember(conn, id)?;
    if !PROPERTY_TYPES.contains(&kind) {
        return Err(AppError::Invalid(format!("Type de propriété inconnu : {kind}")));
    }
    let old: Option<(String, String)> = conn
        .query_row("SELECT type, options FROM db_properties WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    let (old, old_options) = old.ok_or_else(|| AppError::NotFound(format!("propriété {id}")))?;
    let old_options: Value = serde_json::from_str(&old_options).unwrap_or(Value::Null);
    let rows = search::pages_with_property(conn, id)?;
    conn.execute(
        "UPDATE db_properties SET name = ?2, type = ?3, options = ?4 WHERE id = ?1",
        params![id, name, kind, options.to_string()],
    )?;
    if old != kind {
        conn.execute("DELETE FROM db_values WHERE property_id = ?1", [id])?;
    }
    // Un choix renommé change le texte cherchable de toutes ses lignes.
    if old != kind || old_options.get("choices") != options.get("choices") {
        rows.iter().try_for_each(|r| search::index_props(conn, r))?;
    }
    if old != kind && old == FILE {
        recount_files(conn, &rows)?;
    }
    Ok(())
}

pub fn delete_property(conn: &Connection, id: &str) -> Result<()> {
    remember(conn, id)?;
    let rows = search::pages_with_property(conn, id)?;
    let files = is_file(conn, id)?;
    conn.execute("DELETE FROM db_properties WHERE id = ?1", [id])?;
    rows.iter().try_for_each(|r| search::index_props(conn, r))?;
    if files {
        recount_files(conn, &rows)?;
    }
    Ok(())
}

pub(crate) fn is_file(conn: &Connection, property_id: &str) -> Result<bool> {
    Ok(conn.query_row("SELECT type = 'file' FROM db_properties WHERE id = ?1", [property_id], |r| r.get(0)).optional()?.unwrap_or(false))
}

pub fn move_property(conn: &Connection, id: &str, position: f64) -> Result<()> {
    conn.execute("UPDATE db_properties SET position = ?2 WHERE id = ?1", params![id, position])?;
    Ok(())
}

pub fn add_view(conn: &Connection, db: &str, name: &str, kind: &str, config: &Value) -> Result<View> {
    check_db(conn, db)?;
    insert_view(conn, db, name, kind, config)
}

pub fn update_view(conn: &Connection, id: &str, name: &str, kind: &str, config: &Value) -> Result<()> {
    if !VIEW_TYPES.contains(&kind) {
        return Err(AppError::Invalid(format!("Type de vue inconnu : {kind}")));
    }
    conn.execute(
        "UPDATE db_views SET name = ?2, type = ?3, config = ?4 WHERE id = ?1",
        params![id, name, kind, config.to_string()],
    )?;
    Ok(())
}

pub fn delete_view(conn: &Connection, id: &str) -> Result<()> {
    let db: Option<String> =
        conn.query_row("SELECT database_id FROM db_views WHERE id = ?1", [id], |r| r.get(0)).optional()?;
    let Some(db) = db else { return Ok(()) };
    versions::snapshot_database(conn, &db, false)?;
    let n: i64 = conn.query_row("SELECT COUNT(*) FROM db_views WHERE database_id = ?1", [&db], |r| r.get(0))?;
    if n <= 1 {
        return Err(AppError::Invalid("Une base garde toujours au moins une vue".into()));
    }
    conn.execute("DELETE FROM db_views WHERE id = ?1", [id])?;
    Ok(())
}

/// Déplace une vue parmi les onglets de sa base (position fractionnaire, comme une colonne).
pub fn move_view(conn: &Connection, id: &str, position: f64) -> Result<()> {
    conn.execute("UPDATE db_views SET position = ?2 WHERE id = ?1", params![id, position])?;
    Ok(())
}

/// Ajoute une ligne (une page enfant), avec des valeurs initiales éventuelles.
pub fn add_row(conn: &mut Connection, db: &str, title: &str, values: &HashMap<String, Value>) -> Result<Row> {
    check_db(conn, db)?;
    let tx = conn.transaction()?;
    versions::snapshot_database(&tx, db, false)?;
    let page = pages::create(&tx, Some(db), title, "document")?;
    for (prop, val) in values {
        set_value_tx(&tx, &page.id, prop, val)?;
    }
    if !values.is_empty() {
        search::index_props(&tx, &page.id)?;
    }
    tx.commit()?;
    Ok(Row { page, values: values.clone() })
}

fn set_value_tx(conn: &Connection, page_id: &str, property_id: &str, value: &Value) -> Result<()> {
    if value.is_null() {
        conn.execute("DELETE FROM db_values WHERE page_id = ?1 AND property_id = ?2", params![page_id, property_id])?;
    } else {
        conn.execute(
            "INSERT INTO db_values (page_id, property_id, value) VALUES (?1, ?2, ?3)
             ON CONFLICT(page_id, property_id) DO UPDATE SET value = excluded.value",
            params![page_id, property_id, value.to_string()],
        )?;
    }
    conn.execute("UPDATE pages SET updated_at = ?2 WHERE id = ?1", params![page_id, now_ms()])?;
    if is_file(conn, property_id)? {
        pages::refresh_refs(conn, page_id)?;
    }
    Ok(())
}

/// Refuse une propriété qui n'est pas de la base de cette ligne.
pub(crate) fn check_owner(conn: &Connection, page_id: &str, property_id: &str) -> Result<()> {
    let ok: bool = conn
        .query_row(
            "SELECT 1 FROM db_properties pr JOIN pages p ON p.parent_id = pr.database_id
             WHERE pr.id = ?1 AND p.id = ?2",
            params![property_id, page_id],
            |_| Ok(true),
        )
        .optional()?
        .unwrap_or(false);
    if !ok {
        return Err(AppError::Invalid("Cette propriété n'appartient pas à la base de la ligne".into()));
    }
    Ok(())
}

/// Définit la valeur d'une propriété pour une ligne (`null` efface).
pub fn set_value(conn: &Connection, page_id: &str, property_id: &str, value: &Value) -> Result<()> {
    check_owner(conn, page_id, property_id)?;
    remember(conn, property_id)?;
    set_value_tx(conn, page_id, property_id, value)?;
    search::index_props(conn, page_id)
}

/// Définit une propriété pour plusieurs lignes d'un coup : toutes, ou aucune en cas d'erreur.
pub fn set_values(conn: &mut Connection, property_id: &str, values: &HashMap<String, Value>) -> Result<()> {
    let tx = conn.transaction()?;
    for (page_id, value) in values {
        set_value(&tx, page_id, property_id, value)?;
    }
    tx.commit()?;
    Ok(())
}

/// Remet une propriété telle qu'elle était (supprimée, ou changée de type), avec ses valeurs.
/// Même identifiant : vues et formules la retrouvent. Les lignes disparues depuis sont ignorées.
pub fn restore_property(conn: &mut Connection, p: &Property, values: &HashMap<String, Value>) -> Result<()> {
    check_db(conn, &p.database_id)?;
    if !PROPERTY_TYPES.contains(&p.kind.as_str()) {
        return Err(AppError::Invalid(format!("Type de propriété inconnu : {}", p.kind)));
    }
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO db_properties (id, database_id, name, type, options, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, options = excluded.options",
        params![p.id, p.database_id, p.name, p.kind, p.options.to_string(), p.position],
    )?;
    let mut touched = search::pages_with_property(&tx, &p.id)?;
    tx.execute("DELETE FROM db_values WHERE property_id = ?1", [&p.id])?;
    for (page_id, value) in values.iter().filter(|(_, v)| !v.is_null()) {
        tx.execute(
            "INSERT INTO db_values (page_id, property_id, value) SELECT id, ?2, ?3 FROM pages WHERE id = ?1 AND parent_id = ?4",
            params![page_id, p.id, value.to_string(), p.database_id],
        )?;
    }
    touched.extend(values.keys().cloned());
    touched.iter().try_for_each(|r| search::index_props(&tx, r))?;
    if p.kind == FILE {
        touched.retain(|r| pages::get(&tx, r).is_ok());
        recount_files(&tx, &touched)?;
    }
    tx.commit()?;
    Ok(())
}

/// Remet une vue supprimée, avec le même identifiant.
pub fn restore_view(conn: &Connection, v: &View) -> Result<()> {
    check_db(conn, &v.database_id)?;
    if !VIEW_TYPES.contains(&v.kind.as_str()) {
        return Err(AppError::Invalid(format!("Type de vue inconnu : {}", v.kind)));
    }
    conn.execute(
        "INSERT OR IGNORE INTO db_views (id, database_id, name, type, config, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![v.id, v.database_id, v.name, v.kind, v.config.to_string(), v.position],
    )?;
    Ok(())
}

/// Valeurs d'une page si c'est une ligne de base (pour l'afficher en tête de page).
pub fn row_of(conn: &Connection, page_id: &str) -> Result<Option<(Vec<Property>, Row)>> {
    let page = pages::get(conn, page_id)?;
    let Some(parent) = page.parent_id.clone() else { return Ok(None) };
    let parent_kind: Option<String> =
        conn.query_row("SELECT kind FROM pages WHERE id = ?1", [&parent], |r| r.get(0)).optional()?;
    if parent_kind.as_deref() != Some(KIND) {
        return Ok(None);
    }
    let props = properties(conn, &parent)?;
    let mut stmt = conn.prepare("SELECT property_id, value FROM db_values WHERE page_id = ?1")?;
    let values = stmt
        .query_map([page_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .filter_map(|r| r.ok())
        .map(|(k, v)| (k, serde_json::from_str(&v).unwrap_or(Value::Null)))
        .collect();
    Ok(Some((props, Row { page, values })))
}
