//! Copie d'une page avec tout ce qui va avec : contenu, couverture, catégories, propriétés,
//! et pour une base de données ses colonnes, ses vues et ses fiches.

use crate::error::{AppError, Result};
use crate::pages::{self, PageMeta, KIND_FOLDER};
use crate::databases;
use crate::util::new_id;
use rusqlite::{params, Connection};
use serde_json::Value;
use std::collections::HashMap;

/// Ancien identifiant → identifiant de la copie.
type Ids = HashMap<String, String>;

/// Copie une page juste à côté de l'originale.
pub fn duplicate(conn: &mut Connection, id: &str) -> Result<PageMeta> {
    let src = pages::get(conn, id)?;
    let title = if src.title.trim().is_empty() { String::new() } else { format!("{} (copie)", src.title) };
    let tx = conn.transaction()?;
    let copy = copy_page(&tx, &src, src.parent_id.as_deref(), &title)?;
    let siblings: Vec<String> = pages::list(&tx)?
        .into_iter()
        .filter(|p| p.parent_id == src.parent_id && p.trashed_at.is_none() && p.id != copy)
        .map(|p| p.id)
        .collect();
    let index = siblings.iter().position(|x| x == id).map_or(siblings.len(), |i| i + 1);
    let page = pages::move_page(&tx, &copy, src.parent_id.as_deref(), index)?;
    tx.commit()?;
    Ok(page)
}

/// Crée une page à partir d'un modèle, à la fin de `parent`.
pub fn from_template(conn: &mut Connection, id: &str, parent: Option<&str>, title: &str) -> Result<PageMeta> {
    let src = pages::get(conn, id)?;
    let tx = conn.transaction()?;
    let copy = copy_page(&tx, &src, parent, title)?;
    let page = pages::get(&tx, &copy)?;
    tx.commit()?;
    Ok(page)
}

fn copy_page(conn: &Connection, src: &PageMeta, parent: Option<&str>, title: &str) -> Result<String> {
    if src.is_locked {
        return Err(AppError::Invalid("Une page verrouillée ne peut pas être dupliquée".into()));
    }
    if src.kind == KIND_FOLDER {
        return Err(AppError::Invalid("Un dossier ne peut pas être dupliqué".into()));
    }
    let copy = pages::create(conn, parent, title, &src.kind)?.id;
    let mut ids = Ids::from([(src.id.clone(), copy.clone())]);
    if src.kind == databases::KIND {
        copy_database(conn, &src.id, &copy, &mut ids)?;
    } else if parent.is_some() && src.parent_id.as_deref() == parent {
        // Fiche copiée dans la même base : elle garde les valeurs de ses colonnes.
        conn.execute(
            "INSERT INTO db_values (page_id, property_id, value) SELECT ?2, property_id, value FROM db_values WHERE page_id = ?1",
            params![src.id, copy],
        )?;
    }
    // Un lien d'une page vers elle-même continue de viser l'originale : seule une base est renumérotée.
    let ids = if src.kind == databases::KIND { ids } else { Ids::new() };
    fill(conn, src, &copy, &ids)?;
    Ok(copy)
}

/// Colonnes, vues et fiches de la base `src`, copiées dans `copy`.
fn copy_database(conn: &Connection, src: &str, copy: &str, ids: &mut Ids) -> Result<()> {
    let db = databases::get(conn, src)?;
    if db.rows.iter().any(|r| r.page.is_locked) {
        return Err(AppError::Invalid("Cette base contient une fiche verrouillée : retire son verrou pour copier la base".into()));
    }
    let templates = databases::templates(conn, src)?;
    let copied: Vec<_> = db.rows.iter().chain(&templates).filter(|r| r.page.kind != KIND_FOLDER && r.page.kind != databases::KIND).collect();
    for p in &db.properties {
        ids.insert(p.id.clone(), new_id());
    }
    // Une fiche peut afficher sa propre base : la copie garde la vue choisie.
    for v in &db.views {
        ids.insert(v.id.clone(), new_id());
    }
    for r in &copied {
        ids.insert(r.page.id.clone(), pages::create(conn, Some(copy), &r.page.title, &r.page.kind)?.id);
    }
    for p in &db.properties {
        conn.execute(
            "INSERT INTO db_properties (id, database_id, name, type, options, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![ids[&p.id], copy, p.name, p.kind, renumber(&p.options, ids).to_string(), p.position],
        )?;
    }
    for v in &db.views {
        conn.execute(
            "INSERT INTO db_views (id, database_id, name, type, config, position) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![ids[&v.id], copy, v.name, v.kind, renumber(&v.config, ids).to_string(), v.position],
        )?;
    }
    for r in &copied {
        for (prop, value) in &r.values {
            // Une valeur laissée par une autre base (fiche déplacée) n'a pas de colonne ici.
            if let Some(prop) = ids.get(prop) {
                conn.execute(
                    "INSERT INTO db_values (page_id, property_id, value) VALUES (?1, ?2, ?3)",
                    params![ids[&r.page.id], prop, renumber(value, ids).to_string()],
                )?;
            }
        }
    }
    for r in &copied {
        fill(conn, &r.page, &ids[&r.page.id], ids)?;
        if r.page.is_template {
            pages::set_template(conn, &ids[&r.page.id], true)?;
        }
    }
    Ok(())
}

/// Icône, couverture, catégories, propriétés de page et contenu de `src`, écrits dans `copy`.
fn fill(conn: &Connection, src: &PageMeta, copy: &str, ids: &Ids) -> Result<()> {
    conn.execute("UPDATE pages SET icon = ?2, cover_file = ?3 WHERE id = ?1", params![copy, src.icon, src.cover_file])?;
    conn.execute(
        "INSERT INTO item_categories (category_id, item_type, item_id)
         SELECT category_id, item_type, ?2 FROM item_categories WHERE item_type = 'page' AND item_id = ?1",
        params![src.id, copy],
    )?;
    conn.execute(
        "INSERT INTO page_property_values (page_id, property_id, value)
         SELECT ?2, property_id, value FROM page_property_values WHERE page_id = ?1",
        params![src.id, copy],
    )?;
    let content = pages::get_content(conn, &src.id)?;
    pages::write_content(conn, &pages::get(conn, copy)?, &renumber(&content.data, ids))
}

/// Remplace les identifiants copiés, en valeur comme en clé (largeur d'une colonne, relation, lien…).
fn renumber(v: &Value, ids: &Ids) -> Value {
    match v {
        Value::String(s) => Value::String(ids.get(s).unwrap_or(s).clone()),
        Value::Array(a) => a.iter().map(|x| renumber(x, ids)).collect(),
        Value::Object(o) => o.iter().map(|(k, x)| (ids.get(k).unwrap_or(k).clone(), renumber(x, ids))).collect(),
        _ => v.clone(),
    }
}
