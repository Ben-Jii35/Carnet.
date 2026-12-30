//! Mot de passe commun : un seul pour les pages, les bases et les dossiers qu'on veut protéger.
//!
//! C'est celui des notes de tâche ([`crate::task_notes`]) : il protège une clé aléatoire, qui protège
//! à son tour la clé de chaque page. Seule la clé commune vit en mémoire : la refermer referme tout.
//!
//! Un dossier ou une base verrouillés n'ont pas de contenu à eux : ils sont marqués, et tout ce qui s'y
//! trouve est chiffré, y compris ce qu'on y ajoute plus tard ([`settle`]). Les colonnes d'une fiche sont
//! chiffrées avec la clé de la fiche dans `locked_values` ; `db_values` n'en garde rien, donc ni le
//! calendrier, ni la recherche, ni l'assistant ne peuvent les lire. Les titres restent visibles.

use crate::crypto::{self, Key};
use crate::databases::{self, Database, Property, Row};
use crate::error::{AppError, Result};
use crate::locked::{self, By, SHARED};
use crate::pages::{self, PageMeta, KIND_FOLDER};
use crate::task_notes::{self, KEY_ID};
use crate::util::now_ms;
use crate::vault::Vault;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{Map, Value};
use std::collections::{BTreeSet, HashMap};

pub(crate) fn closed() -> AppError {
    AppError::Invalid("Verrouillé : entre d'abord le mot de passe commun".into())
}

/// Un dossier et une base se verrouillent avec tout ce qu'ils contiennent.
fn is_box(page: &PageMeta) -> bool {
    page.kind == KIND_FOLDER || page.kind == databases::KIND
}

pub fn is_open(vault: &mut Vault, id: &str) -> bool {
    match pages::get(&vault.conn, id) {
        Ok(p) if p.shared_lock => vault.keys.get(KEY_ID).is_some(),
        _ => vault.keys.get(id).is_some(),
    }
}

/// Dossier ou base verrouillés où se trouve `id`, lui compris.
fn locked_box(conn: &Connection, id: &str) -> Result<Option<String>> {
    Ok(conn
        .query_row(
            "WITH RECURSIVE up(id, parent_id, kind, lock) AS (
               SELECT id, parent_id, kind, is_locked FROM pages WHERE id = ?1
               UNION SELECT p.id, p.parent_id, p.kind, p.is_locked FROM pages p JOIN up ON p.id = up.parent_id
             ) SELECT id FROM up WHERE lock = ?2 AND kind IN ('folder', 'database') LIMIT 1",
            params![id, SHARED],
            |r| r.get(0),
        )
        .optional()?)
}

/// À appeler avant d'ajouter quelque chose sous `parent` : un dossier verrouillé doit être ouvert,
/// sinon l'ajout y resterait en clair.
pub fn check_parent(vault: &mut Vault, parent: Option<&str>) -> Result<()> {
    let Some(parent) = parent else { return Ok(()) };
    if vault.keys.get(KEY_ID).is_none() && locked_box(&vault.conn, parent)?.is_some() {
        return Err(closed());
    }
    Ok(())
}

/// Comme [`check_parent`], pour une page qui existe déjà.
pub fn check_move(vault: &mut Vault, id: &str, parent: Option<&str>) -> Result<()> {
    check_parent(vault, parent)?;
    let Some(parent) = parent else { return Ok(()) };
    if locked_box(&vault.conn, parent)?.is_none() {
        return Ok(());
    }
    let own = pages::get(&vault.conn, id)?;
    if own.is_locked && !own.shared_lock && pages::get(&vault.conn, parent)?.kind == databases::KIND {
        return Err(own_password(1));
    }
    check_rows(&vault.conn, id)
}

fn own_password(n: i64) -> AppError {
    AppError::Invalid(format!("{n} fiche(s) ont leur propre mot de passe : retire d'abord leur verrou, puis recommence"))
}

/// Les colonnes d'une fiche à mot de passe propre ne peuvent pas passer sous le mot de passe commun.
fn check_rows(conn: &Connection, id: &str) -> Result<()> {
    let n: i64 = conn.query_row(
        "WITH RECURSIVE sub(id) AS (SELECT ?1 UNION ALL SELECT p.id FROM pages p JOIN sub ON p.parent_id = sub.id)
         SELECT COUNT(*) FROM pages p JOIN sub ON sub.id = p.id JOIN pages d ON d.id = p.parent_id AND d.kind = 'database'
         WHERE p.is_locked = 1",
        [id],
        |r| r.get(0),
    )?;
    if n > 0 {
        return Err(own_password(n));
    }
    Ok(())
}

/// Verrouille une page, une base ou un dossier avec le mot de passe commun, qui doit être entré.
/// Une page qui avait le sien, ouverte, passe au mot de passe commun.
pub fn lock(vault: &mut Vault, id: &str) -> Result<PageMeta> {
    if vault.keys.get(KEY_ID).is_none() {
        return Err(closed());
    }
    let page = pages::get(&vault.conn, id)?;
    if page.shared_lock {
        return Err(AppError::Invalid("Cette page est déjà verrouillée".into()));
    }
    if page.is_locked {
        locked::share(vault, id)?;
    } else if is_box(&page) {
        check_rows(&vault.conn, id)?;
        let plain = mark(&vault.conn, &page)?;
        settle(vault)?;
        locked::wipe(vault, &plain)?;
    } else {
        let plain = locked::encrypt_page(vault, &page, By::Common)?;
        locked::wipe(vault, &plain)?;
    }
    pages::get(&vault.conn, id)
}

/// Marque un dossier ou une base. L'historique d'une base contient ses fiches : il part avec.
fn mark(conn: &Connection, page: &PageMeta) -> Result<BTreeSet<String>> {
    let plain = crate::versions::used_files(conn, Some(&page.id))?;
    let tx = conn.unchecked_transaction()?;
    tx.execute("UPDATE pages SET is_locked = ?2, updated_at = ?3 WHERE id = ?1", params![page.id, SHARED, now_ms()])?;
    crate::versions::purge(&tx, &page.id)?;
    tx.execute("DELETE FROM ai_chats WHERE page_id = ?1", [&page.id])?;
    tx.commit()?;
    Ok(plain.into_iter().collect())
}

/// Pages encore en clair dans un dossier ou une base verrouillés.
fn pending(conn: &Connection) -> Result<Vec<PageMeta>> {
    let mut stmt = conn.prepare_cached(
        "WITH RECURSIVE box(id) AS (
           SELECT id FROM pages WHERE is_locked = ?1 AND kind IN ('folder', 'database')
           UNION SELECT p.id FROM pages p JOIN box ON p.parent_id = box.id
         ) SELECT p.id FROM pages p JOIN box ON box.id = p.id WHERE p.is_locked = 0",
    )?;
    let ids: Vec<String> = stmt.query_map([SHARED], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    ids.iter().map(|id| pages::get(conn, id)).collect()
}

/// Chiffre ce qui vient d'arriver dans un dossier ou une base verrouillés. Sans effet s'il n'y a rien à
/// faire, ou tant que le mot de passe commun n'est pas entré.
pub fn settle(vault: &mut Vault) -> Result<()> {
    if vault.keys.get(KEY_ID).is_none() {
        return Ok(());
    }
    let mut plain = BTreeSet::new();
    let mut found = pending(&vault.conn)?;
    // Les bases d'abord : c'est leur marque qui fait cacher les colonnes de leurs fiches.
    found.sort_by_key(|p| !is_box(p));
    for page in &found {
        plain.extend(if is_box(page) { mark(&vault.conn, page)? } else { locked::encrypt_page(vault, page, By::Common)? });
    }
    // Fiches verrouillées avant leur base : leur contenu est chiffré, leurs colonnes pas encore.
    let rows: Vec<String> = {
        let mut stmt = vault.conn.prepare_cached(
            "SELECT DISTINCT p.id FROM pages d JOIN pages p ON p.parent_id = d.id AND p.is_locked = ?1
             JOIN db_values v ON v.page_id = p.id WHERE d.is_locked = ?1 AND d.kind = 'database'",
        )?;
        let v = stmt.query_map([SHARED], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        v
    };
    for id in &rows {
        plain.extend(locked::hide_columns(vault, id)?);
    }
    if !found.is_empty() || !rows.is_empty() {
        locked::wipe(vault, &plain)?;
    }
    Ok(())
}

/// Retire le verrou d'une page, d'une base ou d'un dossier : tout ce qu'il contient revient en clair.
pub fn unlock_for_good(vault: &mut Vault, id: &str, password: &str) -> Result<PageMeta> {
    task_notes::unlock(vault, password)?;
    let page = pages::get(&vault.conn, id)?;
    if let Some(parent) = &page.parent_id {
        if locked_box(&vault.conn, parent)?.is_some() {
            return Err(AppError::Invalid("Cette page est dans un dossier ou une base verrouillés : retire leur verrou, ou déplace-la ailleurs".into()));
        }
    }
    let ids = if is_box(&page) { pages::descendants(&vault.conn, id)? } else { vec![id.to_string()] };
    release(vault, &ids)?;
    pages::get(&vault.conn, id)
}

/// Remet en clair les pages de `ids` sous le mot de passe commun. Les marques des dossiers partent en
/// dernier : interrompu, le verrou reste entier et se retire à nouveau.
fn release(vault: &mut Vault, ids: &[String]) -> Result<()> {
    let mut boxes = vec![];
    for id in ids {
        let p = pages::get(&vault.conn, id)?;
        if !p.shared_lock {
            continue;
        }
        if is_box(&p) {
            boxes.push(p.id);
        } else {
            locked::decrypt_page(vault, id)?;
        }
    }
    let tx = vault.conn.transaction()?;
    for id in &boxes {
        tx.execute("UPDATE pages SET is_locked = 0 WHERE id = ?1", [id])?;
    }
    tx.commit()?;
    Ok(())
}

/// Tout ce que protège le mot de passe commun revient en clair (avant de le retirer).
pub(crate) fn release_all(vault: &mut Vault) -> Result<()> {
    let ids: Vec<String> = {
        let mut stmt = vault.conn.prepare("SELECT id FROM pages WHERE is_locked = ?1")?;
        let v = stmt.query_map([SHARED], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        v
    };
    release(vault, &ids)
}

// ---------- Colonnes des fiches ----------

/// La base de cette fiche est-elle verrouillée ?
pub(crate) fn hides_values(conn: &Connection, page: &PageMeta) -> Result<bool> {
    let Some(parent) = &page.parent_id else { return Ok(false) };
    let base = pages::get(conn, parent)?;
    Ok(base.kind == databases::KIND && base.shared_lock)
}

fn aad(id: &str) -> Vec<u8> {
    format!("carnet:values:{id}").into_bytes()
}

/// Colonnes encore en clair d'une fiche.
pub(crate) fn plain_values(conn: &Connection, id: &str) -> Result<Value> {
    let mut stmt = conn.prepare_cached("SELECT property_id, value FROM db_values WHERE page_id = ?1")?;
    let rows = stmt.query_map([id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut out = Map::new();
    for r in rows {
        let (k, v) = r?;
        out.insert(k, serde_json::from_str(&v).unwrap_or(Value::Null));
    }
    Ok(Value::Object(out))
}

/// Colonnes chiffrées d'une fiche (vide s'il n'y en a pas).
pub(crate) fn read_values(conn: &Connection, key: &Key, id: &str) -> Result<Value> {
    let blob: Option<Vec<u8>> =
        conn.prepare_cached("SELECT data FROM locked_values WHERE page_id = ?1")?.query_row([id], |r| r.get(0)).optional()?;
    match blob {
        Some(b) => Ok(serde_json::from_slice(&crypto::open(key, &b, &aad(id))?)?),
        None => Ok(Value::Object(Map::new())),
    }
}

/// Remplace les colonnes chiffrées d'une fiche.
pub(crate) fn write_values(conn: &Connection, key: &Key, id: &str, values: &Value) -> Result<()> {
    conn.prepare_cached("INSERT INTO locked_values (page_id, data) VALUES (?1, ?2) ON CONFLICT(page_id) DO UPDATE SET data = excluded.data")?
        .execute(params![id, crypto::seal(key, &serde_json::to_vec(values)?, &aad(id))?])?;
    Ok(())
}

/// Remet les colonnes en clair. Celles supprimées entre-temps sont oubliées.
pub(crate) fn show_values(conn: &Connection, id: &str, values: &Value) -> Result<()> {
    for (prop, v) in values.as_object().into_iter().flatten() {
        conn.execute(
            "INSERT INTO db_values (page_id, property_id, value) SELECT ?1, id, ?3 FROM db_properties WHERE id = ?2
             ON CONFLICT(page_id, property_id) DO NOTHING",
            params![id, prop, v.to_string()],
        )?;
    }
    conn.execute("DELETE FROM locked_values WHERE page_id = ?1", [id])?;
    Ok(())
}

fn fill(vault: &mut Vault, rows: &mut [Row]) -> Result<()> {
    for r in rows.iter_mut().filter(|r| r.page.is_locked) {
        let key = locked::key_for(vault, &r.page.id)?;
        if let Value::Object(m) = read_values(&vault.conn, &key, &r.page.id)? {
            r.values.extend(m);
        }
    }
    Ok(())
}

/// Colonnes des bases liées : lues si elles sont ouvertes, sinon laissées vides.
fn fill_linked(vault: &mut Vault, linked: &mut [Database]) -> Result<()> {
    if vault.keys.get(KEY_ID).is_some() {
        for d in linked.iter_mut().filter(|d| d.page.shared_lock) {
            fill(vault, &mut d.rows)?;
        }
    }
    Ok(())
}

/// [`databases::get`], verrou compris.
pub fn database(vault: &mut Vault, id: &str) -> Result<Database> {
    let mut db = databases::get(&vault.conn, id)?;
    if db.page.shared_lock {
        if vault.keys.get(KEY_ID).is_none() {
            return Err(closed());
        }
        fill(vault, &mut db.rows)?;
    }
    fill_linked(vault, &mut db.linked)?;
    Ok(db)
}

/// [`databases::row_of`] et ses bases liées, verrou compris.
pub fn row_of(vault: &mut Vault, id: &str) -> Result<Option<(Vec<Property>, Row, Vec<Database>)>> {
    let Some((properties, row)) = databases::row_of(&vault.conn, id)? else { return Ok(None) };
    let mut rows = [row];
    if hides_values(&vault.conn, &rows[0].page)? {
        fill(vault, &mut rows)?;
    }
    let [row] = rows;
    let mut linked = databases::linked(&vault.conn, row.page.parent_id.as_deref().unwrap_or_default(), &properties)?;
    fill_linked(vault, &mut linked)?;
    Ok(Some((properties, row, linked)))
}

/// Base verrouillée de cette colonne, si elle l'est. Refuse si elle n'est pas ouverte.
fn hidden_base(vault: &mut Vault, property_id: &str) -> Result<Option<String>> {
    let base: Option<String> = vault
        .conn
        .query_row(
            "SELECT d.id FROM db_properties pr JOIN pages d ON d.id = pr.database_id AND d.is_locked = ?2 WHERE pr.id = ?1",
            params![property_id, SHARED],
            |r| r.get(0),
        )
        .optional()?;
    if base.is_some() && vault.keys.get(KEY_ID).is_none() {
        return Err(closed());
    }
    Ok(base)
}

/// Écrit `values` (fiche → valeur, `null` efface) dans une colonne d'une base verrouillée : tout ou rien.
fn put(vault: &mut Vault, property_id: &str, values: &[(String, Value)]) -> Result<()> {
    let keys = values.iter().map(|(id, _)| locked::key_for(vault, id)).collect::<Result<Vec<_>>>()?;
    let file = databases::is_file(&vault.conn, property_id)?;
    let tx = vault.conn.transaction()?;
    for ((id, value), key) in values.iter().zip(&keys) {
        let mut all = read_values(&tx, key, id)?;
        let Some(map) = all.as_object_mut() else { continue };
        let changed = if value.is_null() { map.remove(property_id).is_some() } else { map.insert(property_id.into(), value.clone()).as_ref() != Some(value) };
        if changed {
            write_values(&tx, key, id, &all)?;
            tx.execute("UPDATE pages SET updated_at = ?2 WHERE id = ?1", params![id, now_ms()])?;
            if file {
                locked::recount_files(&tx, key, id)?;
            }
        }
    }
    tx.commit()?;
    Ok(())
}

/// Fiches (et modèles de fiche) d'une base verrouillée.
fn rows_of(conn: &Connection, base: &str) -> Result<Vec<String>> {
    let mut stmt = conn.prepare("SELECT id FROM pages WHERE parent_id = ?1 AND is_locked = ?2")?;
    let ids = stmt.query_map(params![base, SHARED], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    Ok(ids)
}

pub fn set_values(vault: &mut Vault, property_id: &str, values: &HashMap<String, Value>) -> Result<()> {
    if hidden_base(vault, property_id)?.is_none() {
        return databases::set_values(&mut vault.conn, property_id, values);
    }
    values.keys().try_for_each(|id| databases::check_owner(&vault.conn, id, property_id))?;
    let list: Vec<_> = values.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
    put(vault, property_id, &list)
}

pub fn set_value(vault: &mut Vault, page_id: &str, property_id: &str, value: &Value) -> Result<()> {
    if hidden_base(vault, property_id)?.is_none() {
        return databases::set_value(&vault.conn, page_id, property_id, value);
    }
    databases::check_owner(&vault.conn, page_id, property_id)?;
    put(vault, property_id, &[(page_id.into(), value.clone())])
}

pub fn add_row(vault: &mut Vault, base: &str, title: &str, values: &HashMap<String, Value>) -> Result<Row> {
    check_parent(vault, Some(base))?;
    let row = databases::add_row(&mut vault.conn, base, title, values)?;
    settle(vault)?;
    Ok(Row { page: pages::get(&vault.conn, &row.page.id)?, values: row.values })
}

/// Efface une colonne dans toutes les fiches de `base`, avant que son type ne change ou qu'elle disparaisse.
fn clear(vault: &mut Vault, base: &str, property_id: &str) -> Result<()> {
    let rows: Vec<_> = rows_of(&vault.conn, base)?.into_iter().map(|id| (id, Value::Null)).collect();
    put(vault, property_id, &rows)
}

pub fn update_property(vault: &mut Vault, id: &str, name: &str, kind: &str, options: &Value) -> Result<()> {
    if let Some(base) = hidden_base(vault, id)? {
        let same = databases::properties(&vault.conn, &base)?.iter().any(|p| p.id == id && p.kind == kind);
        if !same && databases::PROPERTY_TYPES.contains(&kind) {
            clear(vault, &base, id)?;
        }
    }
    databases::update_property(&vault.conn, id, name, kind, options)
}

pub fn delete_property(vault: &mut Vault, id: &str) -> Result<()> {
    if let Some(base) = hidden_base(vault, id)? {
        clear(vault, &base, id)?;
    }
    databases::delete_property(&vault.conn, id)
}

pub fn restore_property(vault: &mut Vault, p: &Property, values: &HashMap<String, Value>) -> Result<()> {
    if !pages::get(&vault.conn, &p.database_id)?.shared_lock {
        return databases::restore_property(&mut vault.conn, p, values);
    }
    if vault.keys.get(KEY_ID).is_none() {
        return Err(closed());
    }
    databases::restore_property(&mut vault.conn, p, &HashMap::new())?;
    let rows: Vec<_> = rows_of(&vault.conn, &p.database_id)?.into_iter().map(|id| { let v = values.get(&id).cloned().unwrap_or(Value::Null); (id, v) }).collect();
    put(vault, &p.id, &rows)
}
