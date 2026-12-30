//! Tests V2 : migration depuis un coffre V1, couverture, rétroliens, modèles, Markdown.

use carnet_lib::{db, files, markdown, pages, search, trash, vault::Vault};
use serde_json::json;
use std::fs;
use tempfile::TempDir;

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V2").unwrap();
    (dir, v)
}

#[test]
fn v1_vault_is_migrated_without_data_loss() {
    let (_dir, v) = new_vault();
    let p = pages::create(&v.conn, None, "Ancienne page", "document").unwrap();
    // On ramène la base à l'état exact du schéma 1.
    v.conn
        .execute_batch(
            "ALTER TABLE events DROP COLUMN reminder; DROP INDEX idx_tasks_parent; ALTER TABLE tasks DROP COLUMN parent_id; ALTER TABLE tasks DROP COLUMN rrule; DROP TABLE page_versions; DROP TRIGGER trg_pages_categories; DROP TRIGGER trg_tasks_categories; DROP TRIGGER trg_events_categories; DROP TABLE page_property_values; DROP TABLE page_properties; DROP TABLE item_categories; DROP TABLE categories;
             DROP TABLE events; DROP TABLE calendars; DROP TABLE tasks;
             DROP TABLE locked_files; DROP TABLE page_keys;
             DROP TABLE db_values; DROP TABLE db_views; DROP TABLE db_properties;
             ALTER TABLE pages DROP COLUMN is_template; DROP TABLE file_text; DROP TABLE ai_chats; DROP TABLE locked_values; PRAGMA user_version = 1;",
        )
        .unwrap();
    let root = v.root.clone();
    drop(v);
    let v = Vault::open(&root).unwrap();
    assert_eq!(db::schema_version(&v.conn).unwrap(), db::SCHEMA_VERSION);
    let got = pages::get(&v.conn, &p.id).unwrap();
    assert_eq!(got.title, "Ancienne page");
    assert!(!got.is_template);
    assert_eq!(v.config.schema_version, db::SCHEMA_VERSION);
}

#[test]
fn cover_counts_as_reference() {
    let (_dir, mut v) = new_vault();
    let f = files::import_bytes(&v, "cover.jpg", b"jpegdata").unwrap();
    let p = pages::create(&v.conn, None, "P", "document").unwrap();
    pages::set_cover(&mut v.conn, &p.id, Some(&f.id)).unwrap();
    assert_eq!(files::ref_count(&v.conn, &f.id).unwrap(), 1);
    // Enregistrer le contenu ne fait pas perdre la référence de la couverture.
    pages::save_content(&mut v.conn, &p.id, &json!({"type":"doc","content":[{"type":"paragraph"}]})).unwrap();
    assert_eq!(files::ref_count(&v.conn, &f.id).unwrap(), 1);
    pages::set_cover(&mut v.conn, &p.id, None).unwrap();
    trash::empty(&mut v).unwrap();
    assert!(!files::file_path(&v.files_dir(), &f).exists());
}

#[test]
fn backlinks_follow_page_links() {
    let (_dir, mut v) = new_vault();
    let a = pages::create(&v.conn, None, "A", "document").unwrap();
    let b = pages::create(&v.conn, None, "B", "document").unwrap();
    let doc = json!({"type":"doc","content":[{"type":"paragraph","content":[
        {"type":"text","text":"voir "},{"type":"pageLink","attrs":{"pageId": b.id, "label":"B"}}]}]});
    pages::save_content(&mut v.conn, &a.id, &doc).unwrap();
    let bl = pages::backlinks(&v.conn, &b.id).unwrap();
    assert_eq!(bl.len(), 1);
    assert_eq!(bl[0].id, a.id);
    pages::trash(&v.conn, &a.id).unwrap();
    assert!(pages::backlinks(&v.conn, &b.id).unwrap().is_empty());
}

#[test]
fn templates_are_hidden_from_search() {
    let (_dir, mut v) = new_vault();
    let t = pages::create(&v.conn, None, "Modèle réunion", "document").unwrap();
    pages::save_content(&mut v.conn, &t.id, &json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"ordre du jour"}]}]})).unwrap();
    assert_eq!(search::search(&v.conn, "ordre", 5).unwrap().len(), 1);
    pages::set_template(&v.conn, &t.id, true).unwrap();
    assert!(search::search(&v.conn, "ordre", 5).unwrap().is_empty());
}

#[test]
fn markdown_round_trip_copies_images() {
    let (dir, v) = new_vault();
    let src = dir.path().join("import");
    fs::create_dir_all(src.join("img")).unwrap();
    fs::write(src.join("img/photo une.png"), b"\x89PNGxx").unwrap();
    fs::write(src.join("note.md"), "# Ma note\n\nTexte ![photo](img/photo%20une.png) et ![web](https://ex.com/a.png)\n").unwrap();

    let imp = markdown::import(&v, &src.join("note.md")).unwrap();
    assert_eq!(imp.title, "Ma note");
    assert_eq!(imp.images, 1);
    assert!(imp.markdown.contains("carnet-file:"));
    assert!(imp.markdown.contains("https://ex.com/a.png"));

    let out = dir.path().join("export/Ma note.md");
    fs::create_dir_all(out.parent().unwrap()).unwrap();
    assert_eq!(markdown::export(&v, &imp.markdown, &out).unwrap(), 1);
    let text = fs::read_to_string(&out).unwrap();
    assert!(text.contains("](assets/"), "{text}");
    assert_eq!(fs::read_dir(dir.path().join("export/assets")).unwrap().count(), 1);
}
