//! Lecture et écriture générique des lignes du coffre, pour le journal de synchro.
//!
//! Chaque ligne est identifiée par sa table et sa clé primaire (en JSON). Son contenu est
//! encodé en JSON de façon stable pour pouvoir le hacher et le comparer entre appareils.

use crate::error::Result;
use rusqlite::types::Value as Sql;
use rusqlite::Connection;
use serde_json::{json, Value as J};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap};

/// Tables synchronisées. L'historique des versions et l'index plein texte restent
/// propres à chaque appareil (l'index est reconstruit après chaque rejeu).
pub const TABLES: &[&str] = &[
    "files",
    "pages",
    "page_content",
    "file_refs",
    "page_links",
    "db_properties",
    "db_values",
    "db_views",
    "page_keys",
    "locked_files",
    "tasks",
    "calendars",
    "events",
    "categories",
    "item_categories",
    "page_properties",
    "page_property_values",
    "settings",
];

pub type Row = BTreeMap<String, J>;

#[derive(Debug, Clone)]
pub struct TableInfo {
    pub name: String,
    pub cols: Vec<String>,
    pub pk: Vec<String>,
}

pub fn table_info(conn: &Connection, table: &str) -> Result<Option<TableInfo>> {
    let mut st = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let mut cols = Vec::new();
    let mut pk: Vec<(i64, String)> = Vec::new();
    let rows = st.query_map([], |r| Ok((r.get::<_, String>(1)?, r.get::<_, i64>(5)?)))?;
    for r in rows {
        let (name, k) = r?;
        if k > 0 {
            pk.push((k, name.clone()));
        }
        cols.push(name);
    }
    if cols.is_empty() || pk.is_empty() {
        return Ok(None);
    }
    pk.sort();
    Ok(Some(TableInfo { name: table.into(), cols, pk: pk.into_iter().map(|p| p.1).collect() }))
}

pub fn tables(conn: &Connection) -> Result<Vec<TableInfo>> {
    let mut out = Vec::new();
    for t in TABLES {
        if let Some(i) = table_info(conn, t)? {
            out.push(i);
        }
    }
    Ok(out)
}

fn to_json(v: Sql) -> J {
    match v {
        Sql::Null => J::Null,
        Sql::Integer(i) => json!(i),
        Sql::Real(f) => serde_json::Number::from_f64(f).map(J::Number).unwrap_or(J::Null),
        Sql::Text(s) => J::String(s),
        Sql::Blob(b) => json!({ "$b": hex::encode(b) }),
    }
}

fn to_sql(v: &J) -> Sql {
    match v {
        J::Null => Sql::Null,
        J::Bool(b) => Sql::Integer(*b as i64),
        J::Number(n) => match n.as_i64() {
            Some(i) => Sql::Integer(i),
            None => Sql::Real(n.as_f64().unwrap_or(0.0)),
        },
        J::String(s) => Sql::Text(s.clone()),
        J::Object(o) => match o.get("$b").and_then(|b| b.as_str()).and_then(|h| hex::decode(h).ok()) {
            Some(b) => Sql::Blob(b),
            None => Sql::Text(v.to_string()),
        },
        J::Array(_) => Sql::Text(v.to_string()),
    }
}

pub fn row_hash(row: &Row) -> String {
    let bytes = serde_json::to_vec(row).expect("ligne sérialisable");
    hex::encode(Sha256::digest(bytes))
}

fn key_of(t: &TableInfo, row: &Row) -> String {
    let k: Vec<&J> = t.pk.iter().map(|c| row.get(c).unwrap_or(&J::Null)).collect();
    serde_json::to_string(&k).expect("clé sérialisable")
}

/// Toutes les lignes d'une table : clé → (empreinte, ligne).
pub fn snapshot(conn: &Connection, t: &TableInfo) -> Result<HashMap<String, (String, Row)>> {
    let mut st = conn.prepare(&format!("SELECT {} FROM {}", quoted(&t.cols), t.name))?;
    let mut rows = st.query([])?;
    let mut out = HashMap::new();
    while let Some(r) = rows.next()? {
        let mut row = Row::new();
        for (i, c) in t.cols.iter().enumerate() {
            row.insert(c.clone(), to_json(r.get::<_, Sql>(i)?));
        }
        out.insert(key_of(t, &row), (row_hash(&row), row));
    }
    Ok(out)
}

/// Une ligne par sa clé, si elle existe.
pub fn get(conn: &Connection, t: &TableInfo, key: &str) -> Result<Option<Row>> {
    let kv: Vec<J> = serde_json::from_str(key)?;
    let cond = t.pk.iter().enumerate().map(|(i, c)| format!("\"{c}\" IS ?{}", i + 1)).collect::<Vec<_>>().join(" AND ");
    let mut st = conn.prepare(&format!("SELECT {} FROM {} WHERE {cond}", quoted(&t.cols), t.name))?;
    let params: Vec<Sql> = kv.iter().map(to_sql).collect();
    let mut rows = st.query(rusqlite::params_from_iter(params))?;
    match rows.next()? {
        Some(r) => {
            let mut row = Row::new();
            for (i, c) in t.cols.iter().enumerate() {
                row.insert(c.clone(), to_json(r.get::<_, Sql>(i)?));
            }
            Ok(Some(row))
        }
        None => Ok(None),
    }
}

/// Écrit (ou supprime si `row` vaut `None`) une ligne. Les colonnes inconnues sont ignorées,
/// les colonnes absentes gardent leur valeur par défaut.
pub fn put(conn: &Connection, t: &TableInfo, key: &str, row: Option<&Row>) -> Result<()> {
    match row {
        None => {
            let kv: Vec<J> = serde_json::from_str(key)?;
            let cond =
                t.pk.iter().enumerate().map(|(i, c)| format!("\"{c}\" IS ?{}", i + 1)).collect::<Vec<_>>().join(" AND ");
            let params: Vec<Sql> = kv.iter().map(to_sql).collect();
            conn.execute(&format!("DELETE FROM {} WHERE {cond}", t.name), rusqlite::params_from_iter(params))?;
        }
        Some(row) => {
            let cols: Vec<&String> = t.cols.iter().filter(|c| row.contains_key(*c)).collect();
            let names = cols.iter().map(|c| format!("\"{c}\"")).collect::<Vec<_>>().join(", ");
            let marks = (1..=cols.len()).map(|i| format!("?{i}")).collect::<Vec<_>>().join(", ");
            let params: Vec<Sql> = cols.iter().map(|c| to_sql(&row[*c])).collect();
            conn.execute(
                &format!("INSERT OR REPLACE INTO {} ({names}) VALUES ({marks})", t.name),
                rusqlite::params_from_iter(params),
            )?;
        }
    }
    Ok(())
}

fn quoted(cols: &[String]) -> String {
    cols.iter().map(|c| format!("\"{c}\"")).collect::<Vec<_>>().join(", ")
}

/// Texte d'une valeur JSON de ligne, si c'est une chaîne.
pub fn text<'a>(row: &'a Row, col: &str) -> Option<&'a str> {
    row.get(col).and_then(|v| v.as_str())
}

/// Octets d'une colonne BLOB encodée par [`snapshot`].
pub fn blob(row: &Row, col: &str) -> Option<Vec<u8>> {
    match to_sql(row.get(col)?) {
        Sql::Blob(b) => Some(b),
        Sql::Text(s) => Some(s.into_bytes()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn values_roundtrip() {
        for v in [Sql::Null, Sql::Integer(3), Sql::Real(1.5), Sql::Real(2.0), Sql::Text("é".into()), Sql::Blob(vec![0, 255])] {
            let j = to_json(v.clone());
            let back: J = serde_json::from_str(&serde_json::to_string(&j).unwrap()).unwrap();
            assert_eq!(to_sql(&back), v);
        }
    }
}
