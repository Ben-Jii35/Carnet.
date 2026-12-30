//! Tests V11 : recherche dans les colonnes des bases, coffre ouvert une seule fois, sauvegarde manquée.

use carnet_lib::crypto::KdfParams;
use carnet_lib::app_config::AppConfig;
use carnet_lib::state::{backup_if_due, note_backup, AppState};
use carnet_lib::{ai_pages, databases, db, locked, pages, search, vault::Vault};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::collections::HashMap;
use tempfile::TempDir;

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V11").unwrap();
    (dir, v)
}

fn found(c: &Connection, q: &str) -> Vec<String> {
    search::search(c, q, 20).unwrap().into_iter().map(|h| h.title).collect()
}

#[test]
fn search_covers_database_columns() {
    let (_d, mut v) = new_vault();
    let client = pages::create(&v.conn, None, "Durand", "document").unwrap();
    let base = databases::create(&mut v.conn, None, "Factures").unwrap().page.id;
    let c = &mut v.conn;
    let city = databases::add_property(c, &base, "Ville", "text", &json!({})).unwrap();
    let price = databases::add_property(c, &base, "Prix", "number", &json!({})).unwrap();
    let rel = databases::add_property(c, &base, "Client", "relation", &json!({})).unwrap();
    let opts = json!({"choices": [{"id": "a", "name": "Urgent", "color": "red"}, {"id": "b", "name": "Payé", "color": "green"}]});
    let tags = databases::add_property(c, &base, "Étiquettes", "multi_select", &opts).unwrap();
    let state = databases::add_property(c, &base, "État", "select", &opts).unwrap();
    let vals: HashMap<String, Value> = [(city.id.clone(), json!("Orléans")), (tags.id.clone(), json!(["a", "b"]))].into();
    let row = databases::add_row(c, &base, "F-1", &vals).unwrap().page.id;
    databases::set_value(c, &row, &price.id, &json!(1250)).unwrap();
    databases::set_value(c, &row, &rel.id, &json!([client.id])).unwrap();

    for q in ["orleans", "urgent", "1250", "durand F-1", "Payé orl"] {
        assert_eq!(found(c, q).iter().filter(|t| *t == "F-1").count(), 1, "{q}");
    }
    assert!(search::search(c, "orleans", 5).unwrap()[0].snippet.contains("[[Orléans]]"));

    // Écrire dans la ligne garde ses colonnes ; un mot du texte et un mot de colonne se combinent.
    let doc = json!({"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "relance envoyée"}]}]});
    pages::save_content(c, &row, &doc).unwrap();
    assert_eq!(found(c, "relance orleans"), ["F-1"]);
    // Une valeur amène la base, puis sa fiche qui a du texte ; elle ne compte pas comme mention d'une page.
    assert_eq!(ai_pages::relevant(c, "Orléans", None).unwrap(), [base.clone(), row.clone()]);
    assert!(search::unlinked_mentions(c, &client.id, 5).unwrap().is_empty());

    // Choix renommé, page liée renommée, valeur effacée, propriété supprimée.
    databases::set_value(c, &row, &state.id, &json!("a")).unwrap();
    databases::update_property(c, &state.id, "État", "select", &json!({"choices": [{"id": "a", "name": "Bloqué"}]})).unwrap();
    assert_eq!(found(c, "bloque"), ["F-1"]);
    pages::rename(c, &client.id, "Martin").unwrap();
    assert!(found(c, "durand").is_empty());
    assert_eq!(found(c, "martin").len(), 2);
    databases::set_value(c, &row, &price.id, &Value::Null).unwrap();
    assert!(found(c, "1250").is_empty());
    databases::delete_property(c, &city.id).unwrap();
    assert!(found(c, "orleans").is_empty());

    // Une ligne sortie de sa base perd ses colonnes, puis les retrouve.
    pages::move_page(c, &row, None, 0).unwrap();
    assert!(found(c, "urgent").is_empty());
    pages::move_page(c, &row, Some(&base), 0).unwrap();
    assert_eq!(found(c, "urgent"), ["F-1"]);

    // Verrouillée, elle n'apparaît plus ; déverrouillée pour de bon, elle revient.
    locked::enable(&mut v, &row, "secret-1234", None, KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 }).unwrap();
    assert!(found(&v.conn, "urgent").is_empty());
    locked::disable(&mut v, &row, "secret-1234").unwrap();
    assert_eq!(found(&v.conn, "urgent"), ["F-1"]);
}

#[test]
fn migration_indexes_existing_columns() {
    let (_d, mut v) = new_vault();
    let base = databases::create(&mut v.conn, None, "Livres").unwrap().page.id;
    let author = databases::add_property(&v.conn, &base, "Auteur", "text", &json!({})).unwrap();
    databases::add_row(&mut v.conn, &base, "Germinal", &[(author.id, json!("Zola"))].into()).unwrap();
    // Remet le coffre dans l'état de la version 10.
    v.conn
        .execute_batch(
            "CREATE TEMP TABLE k AS SELECT rowid AS rid, title, text, page_id FROM pages_fts;
             DROP TABLE pages_fts;
             CREATE VIRTUAL TABLE pages_fts USING fts5(title, text, page_id UNINDEXED, tokenize = 'unicode61 remove_diacritics 2');
             INSERT INTO pages_fts (rowid, title, text, page_id) SELECT * FROM k; DROP TABLE k;
             ALTER TABLE events DROP COLUMN reminder; ALTER TABLE tasks DROP COLUMN notes_secret; ALTER TABLE page_versions DROP COLUMN files; DROP TABLE file_text; DROP TABLE ai_chats; DROP TABLE locked_values; PRAGMA user_version = 10;",
        )
        .unwrap();
    assert!(found(&v.conn, "zola").is_empty());
    db::migrate(&mut v.conn).unwrap();
    assert_eq!(found(&v.conn, "zola"), ["Germinal"]);
    assert_eq!(found(&v.conn, "germinal"), ["Germinal"]);
}

#[test]
fn vault_opens_only_once() {
    let (_d, v) = new_vault();
    let root = v.root.clone();
    let err = Vault::open(&root).err().expect("seconde ouverture refusée").to_string();
    assert!(err.contains("déjà ouvert"), "{err}");
    drop(v);
    assert!(Vault::open(&root).is_ok());
}

#[test]
fn failed_backup_is_remembered_until_the_next_success() {
    let (d, mut v) = new_vault();
    let usb = d.path().join("usb");
    v.config.settings.backup.directory = Some(usb.to_string_lossy().into_owned());
    let path = v.info().path;
    let cfg = d.path().join("config.json");
    let state = AppState::new(cfg.clone());
    *state.vault.lock().unwrap() = Some(v);

    let err = backup_if_due(&state).unwrap_err().to_string();
    assert!(err.contains("introuvable") && !usb.exists(), "{err}");
    assert!(note_backup(&state, &path, Some(err.clone())));
    assert!(!note_backup(&state, &path, Some(err.clone())), "une seule alerte par échec");
    // Relu au lancement suivant.
    assert_eq!(AppConfig::load(&cfg).backup_failure.unwrap().message, err);

    // Clé rebranchée : l'essai suivant réussit et l'alerte disparaît.
    std::fs::create_dir(&usb).unwrap();
    assert!(backup_if_due(&state).unwrap());
    assert!(note_backup(&state, &path, None));
    assert!(AppConfig::load(&cfg).backup_failure.is_none());
}
