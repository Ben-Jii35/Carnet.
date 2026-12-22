//! Tests V3 : bases de données.

use carnet_lib::{databases, pages, trash, vault::Vault};
use serde_json::json;
use std::collections::HashMap;
use tempfile::TempDir;

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V3").unwrap();
    (dir, v)
}

#[test]
fn create_database_with_defaults_and_rows() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Tâches").unwrap();
    assert_eq!(db.page.kind, "database");
    assert_eq!(db.properties.len(), 2);
    assert_eq!(db.views.len(), 1);
    let status = &db.properties[0];
    let choice = status.options["choices"][1]["id"].clone();
    let mut vals = HashMap::new();
    vals.insert(status.id.clone(), choice.clone());
    let row = databases::add_row(&mut v.conn, &db.page.id, "Écrire la doc", &vals).unwrap();
    assert_eq!(row.page.parent_id.as_deref(), Some(db.page.id.as_str()));

    let prio = databases::add_property(&v.conn, &db.page.id, "Priorité", "number", &json!({})).unwrap();
    databases::set_value(&v.conn, &row.page.id, &prio.id, &json!(3)).unwrap();
    let got = databases::get(&v.conn, &db.page.id).unwrap();
    assert_eq!(got.rows.len(), 1);
    assert_eq!(got.rows[0].values[&prio.id], json!(3));
    assert_eq!(got.rows[0].values[&status.id], choice);

    // Effacer une valeur.
    databases::set_value(&v.conn, &row.page.id, &prio.id, &serde_json::Value::Null).unwrap();
    assert!(!databases::get(&v.conn, &db.page.id).unwrap().rows[0].values.contains_key(&prio.id));
}

#[test]
fn changing_property_type_clears_values_and_rejects_unknown() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "B").unwrap();
    let p = databases::add_property(&v.conn, &db.page.id, "Note", "text", &json!({})).unwrap();
    let r = databases::add_row(&mut v.conn, &db.page.id, "L", &HashMap::new()).unwrap();
    databases::set_value(&v.conn, &r.page.id, &p.id, &json!("abc")).unwrap();
    databases::update_property(&v.conn, &p.id, "Note", "number", &json!({})).unwrap();
    assert!(databases::get(&v.conn, &db.page.id).unwrap().rows[0].values.is_empty());
    assert!(databases::add_property(&v.conn, &db.page.id, "X", "bogus", &json!({})).is_err());
}

#[test]
fn value_must_belong_to_row_database() {
    let (_d, mut v) = new_vault();
    let a = databases::create(&mut v.conn, None, "A").unwrap();
    let b = databases::create(&mut v.conn, None, "B").unwrap();
    let ra = databases::add_row(&mut v.conn, &a.page.id, "ligne", &HashMap::new()).unwrap();
    assert!(databases::set_value(&v.conn, &ra.page.id, &b.properties[0].id, &json!("x")).is_err());
}

#[test]
fn last_view_cannot_be_deleted_and_rows_follow_trash() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "B").unwrap();
    assert!(databases::delete_view(&v.conn, &db.views[0].id).is_err());
    let k = databases::add_view(&v.conn, &db.page.id, "Kanban", "board", &json!({"groupBy": db.properties[0].id})).unwrap();
    databases::delete_view(&v.conn, &k.id).unwrap();

    let r = databases::add_row(&mut v.conn, &db.page.id, "L", &HashMap::new()).unwrap();
    databases::set_value(&v.conn, &r.page.id, &db.properties[0].id, &json!("x")).unwrap();
    pages::trash(&v.conn, &db.page.id).unwrap();
    trash::empty(&mut v).unwrap();
    let n: i64 = v.conn.query_row("SELECT COUNT(*) FROM db_values", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 0, "valeurs supprimées en cascade");
}

#[test]
fn row_of_returns_properties_for_rows_only() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "B").unwrap();
    let r = databases::add_row(&mut v.conn, &db.page.id, "L", &HashMap::new()).unwrap();
    let plain = pages::create(&v.conn, None, "Normale", "document").unwrap();
    assert!(databases::row_of(&v.conn, &plain.id).unwrap().is_none());
    let (props, row) = databases::row_of(&v.conn, &r.page.id).unwrap().unwrap();
    assert_eq!(props.len(), 2);
    assert_eq!(row.page.id, r.page.id);
}

#[test]
fn annuler_remet_propriete_vue_et_valeurs() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Budget").unwrap();
    let id = db.page.id.clone();
    let prix = databases::add_property(&v.conn, &id, "Prix", "number", &json!({ "format": "euro" })).unwrap();
    let a = databases::add_row(&mut v.conn, &id, "A", &HashMap::new()).unwrap().page.id;
    let b = databases::add_row(&mut v.conn, &id, "B", &HashMap::new()).unwrap().page.id;

    // Plusieurs lignes d'un coup : tout ou rien.
    let vals = HashMap::from([(a.clone(), json!(2)), (b.clone(), json!(3))]);
    databases::set_values(&mut v.conn, &prix.id, &vals).unwrap();
    let bad = HashMap::from([(a.clone(), json!(9)), ("inconnue".to_string(), json!(9))]);
    assert!(databases::set_values(&mut v.conn, &prix.id, &bad).is_err());
    let value = |v: &Vault, page: &str| databases::row_of(&v.conn, page).unwrap().unwrap().1.values.get(&prix.id).cloned();
    assert_eq!(value(&v, &a), Some(json!(2)));

    // Propriété supprimée, puis remise : même identifiant, mêmes valeurs, lignes disparues ignorées.
    databases::delete_property(&v.conn, &prix.id).unwrap();
    assert_eq!(value(&v, &a), None);
    let mut saved = vals.clone();
    saved.insert("disparue".into(), json!(1));
    databases::restore_property(&mut v.conn, &prix, &saved).unwrap();
    assert!(databases::properties(&v.conn, &id).unwrap().contains(&prix));
    assert_eq!(value(&v, &b), Some(json!(3)));

    // Changement de type annulé : les valeurs effacées reviennent.
    databases::update_property(&v.conn, &prix.id, "Prix", "text", &json!({})).unwrap();
    assert_eq!(value(&v, &a), None);
    databases::restore_property(&mut v.conn, &prix, &vals).unwrap();
    assert_eq!(value(&v, &a), Some(json!(2)));

    // La recherche suit : texte introuvable une fois la propriété supprimée, retrouvé après annulation.
    let note = databases::add_property(&v.conn, &id, "Note", "text", &json!({})).unwrap();
    let notes = HashMap::from([(a.clone(), json!("mirabelle"))]);
    databases::set_values(&mut v.conn, &note.id, &notes).unwrap();
    let found = |v: &Vault| carnet_lib::search::search(&v.conn, "mirabelle", 10).unwrap().len();
    assert_eq!(found(&v), 1);
    databases::delete_property(&v.conn, &note.id).unwrap();
    assert_eq!(found(&v), 0);
    databases::restore_property(&mut v.conn, &note, &notes).unwrap();
    assert_eq!(found(&v), 1);

    let vue = databases::add_view(&v.conn, &id, "Kanban", "board", &json!({ "groupBy": null })).unwrap();
    databases::delete_view(&v.conn, &vue.id).unwrap();
    databases::restore_view(&v.conn, &vue).unwrap();
    assert!(databases::views(&v.conn, &id).unwrap().contains(&vue));
}
