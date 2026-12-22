//! Tests d'intégration de la logique critique : coffre, pages, fichiers, corbeille,
//! recherche, sauvegarde et restauration.

use carnet_lib::{backup, db, files, pages, search, trash, vault::Vault};
use serde_json::{json, Value};
use std::fs;
use tempfile::TempDir;

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "Mon Coffre").unwrap();
    (dir, v)
}

fn doc_with_images(text: &str, ids: &[&str]) -> Value {
    let mut content = vec![json!({"type": "paragraph", "content": [{"type": "text", "text": text}]})];
    for id in ids {
        content.push(json!({"type": "image", "attrs": {"fileId": id, "alt": null}}));
    }
    json!({"type": "doc", "content": content})
}

fn png(seed: u8) -> Vec<u8> {
    vec![0x89, b'P', b'N', b'G', seed, seed, seed]
}

// ---------- Coffre ----------

#[test]
fn create_vault_builds_structure() {
    let (dir, v) = new_vault();
    let root = dir.path().join("Mon Coffre");
    assert_eq!(v.root, root);
    for p in ["vault.db", "vault.json"] {
        assert!(root.join(p).is_file(), "{p} manquant");
    }
    for p in ["files/images", "files/documents", "files/drawings", "files/attachments", "backups"] {
        assert!(root.join(p).is_dir(), "{p} manquant");
    }
    let cfg: Value = serde_json::from_str(&fs::read_to_string(root.join("vault.json")).unwrap()).unwrap();
    assert_eq!(cfg["name"], "Mon Coffre");
    assert_eq!(cfg["schemaVersion"], db::SCHEMA_VERSION);
}

#[test]
fn create_vault_refuses_non_empty_folder() {
    let dir = TempDir::new().unwrap();
    fs::create_dir(dir.path().join("X")).unwrap();
    fs::write(dir.path().join("X/a.txt"), "a").unwrap();
    assert!(Vault::create(dir.path(), "X").is_err());
}

#[test]
fn vault_name_is_sanitized() {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "Notes: perso/pro?").unwrap();
    assert_eq!(v.root.file_name().unwrap(), "Notes_ perso_pro_");
    assert_eq!(v.config.name, "Notes: perso/pro?");
}

#[test]
fn reopen_vault_keeps_data_and_id() {
    let (_dir, v) = new_vault();
    let id = v.config.id.clone();
    let p = pages::create(&v.conn, None, "Bonjour", "document").unwrap();
    let root = v.root.clone();
    drop(v);
    let v = Vault::open(&root).unwrap();
    assert_eq!(v.config.id, id);
    assert_eq!(pages::get(&v.conn, &p.id).unwrap().title, "Bonjour");
}

#[test]
fn open_rejects_non_vault() {
    let dir = TempDir::new().unwrap();
    assert!(Vault::open(dir.path()).is_err());
}

#[test]
fn migrations_are_idempotent_and_refuse_newer_schema() {
    let (_dir, mut v) = new_vault();
    db::migrate(&mut v.conn).unwrap();
    assert_eq!(db::schema_version(&v.conn).unwrap(), db::SCHEMA_VERSION);
    v.conn.pragma_update(None, "user_version", db::SCHEMA_VERSION + 1).unwrap();
    assert!(db::migrate(&mut v.conn).is_err());
}

// ---------- Pages ----------

#[test]
fn page_tree_move_and_cycle_protection() {
    let (_dir, v) = new_vault();
    let a = pages::create(&v.conn, None, "A", "document").unwrap();
    let b = pages::create(&v.conn, None, "B", "document").unwrap();
    let c = pages::create(&v.conn, Some(&a.id), "C", "document").unwrap();
    // B passe avant A à la racine.
    let b2 = pages::move_page(&v.conn, &b.id, None, 0).unwrap();
    assert!(b2.position < a.position);
    // A ne peut pas aller sous sa propre fille C.
    assert!(pages::move_page(&v.conn, &a.id, Some(&c.id), 0).is_err());
    // C remonte à la racine entre B et A.
    let c2 = pages::move_page(&v.conn, &c.id, None, 1).unwrap();
    assert!(c2.parent_id.is_none());
    assert!(b2.position < c2.position && c2.position < a.position);
}

#[test]
fn trash_and_restore_page_with_children() {
    let (_dir, v) = new_vault();
    let a = pages::create(&v.conn, None, "A", "document").unwrap();
    let c = pages::create(&v.conn, Some(&a.id), "C", "document").unwrap();
    pages::trash(&v.conn, &a.id).unwrap();
    assert!(pages::get(&v.conn, &c.id).unwrap().trashed_at.is_some());
    let t = trash::list(&v.conn).unwrap();
    assert_eq!(t.pages.len(), 1, "seule la page racine supprimée apparaît");
    pages::restore(&v.conn, &a.id).unwrap();
    assert!(pages::get(&v.conn, &c.id).unwrap().trashed_at.is_none());
}

#[test]
fn restoring_child_of_trashed_parent_goes_to_root() {
    let (_dir, v) = new_vault();
    let a = pages::create(&v.conn, None, "A", "document").unwrap();
    let c = pages::create(&v.conn, Some(&a.id), "C", "document").unwrap();
    pages::trash(&v.conn, &a.id).unwrap();
    let c2 = pages::restore(&v.conn, &c.id).unwrap();
    assert!(c2.parent_id.is_none());
    assert!(c2.trashed_at.is_none());
}

#[test]
fn extract_text_from_tiptap_doc() {
    let doc = json!({"type": "doc", "content": [
        {"type": "heading", "attrs": {"level": 1}, "content": [{"type": "text", "text": "Titre"}]},
        {"type": "paragraph", "content": [{"type": "text", "text": "Un "}, {"type": "text", "marks": [{"type": "bold"}], "text": "mot"}]},
        {"type": "bulletList", "content": [{"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "point"}]}]}]}
    ]});
    assert_eq!(pages::extract_text(&doc), "Titre\nUn mot\npoint");
}

// ---------- Fichiers ----------

#[test]
fn import_is_content_addressed_and_deduplicated() {
    let (_dir, v) = new_vault();
    let f1 = files::import_bytes(&v, "Photo.PNG", &png(1)).unwrap();
    let f2 = files::import_bytes(&v, "copie.png", &png(1)).unwrap();
    assert_eq!(f1.id, f2.id);
    assert_eq!(f1.ext, "png");
    assert_eq!(f1.category, "images");
    let path = v.root.join("files/images").join(format!("{}.png", f1.id));
    assert!(path.is_file());
    assert_eq!(fs::read_dir(v.root.join("files/images")).unwrap().count(), 1);
}

#[test]
fn removing_image_from_page_deletes_file_only_after_trash_is_emptied() {
    let (_dir, mut v) = new_vault();
    let f = files::import_bytes(&v, "a.png", &png(2)).unwrap();
    let path = files::file_path(&v.files_dir(), &f);
    let p = pages::create(&v.conn, None, "P", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("x", &[&f.id])).unwrap();
    assert_eq!(files::ref_count(&v.conn, &f.id).unwrap(), 1);
    assert!(files::get(&v.conn, &f.id).unwrap().unwrap().orphaned_at.is_none());

    // L'image est retirée de la page, mais une version de l'historique la montre encore : elle est gardée.
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("x", &[])).unwrap();
    assert_eq!(trash::empty(&mut v).unwrap().files_deleted, 0);
    assert!(path.is_file());

    // La version disparue, le fichier est orphelin : visible dans la corbeille, encore sur disque.
    v.conn.execute("DELETE FROM page_versions", []).unwrap();
    assert!(path.is_file());
    assert_eq!(trash::list(&v.conn).unwrap().files.len(), 1);

    // Vider la corbeille l'efface du disque.
    let r = trash::empty(&mut v).unwrap();
    assert_eq!(r.files_deleted, 1);
    assert!(!path.exists());
    assert!(files::get(&v.conn, &f.id).unwrap().is_none());
}

#[test]
fn re_adding_orphan_file_cancels_deletion() {
    let (_dir, mut v) = new_vault();
    let f = files::import_bytes(&v, "a.png", &png(3)).unwrap();
    let p = pages::create(&v.conn, None, "P", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("x", &[&f.id])).unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("x", &[])).unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("x", &[&f.id])).unwrap();
    trash::empty(&mut v).unwrap();
    assert!(files::file_path(&v.files_dir(), &f).is_file());
}

#[test]
fn shared_file_is_kept_until_last_reference_is_gone() {
    let (_dir, mut v) = new_vault();
    let f = files::import_bytes(&v, "a.png", &png(4)).unwrap();
    let path = files::file_path(&v.files_dir(), &f);
    let p1 = pages::create(&v.conn, None, "P1", "document").unwrap();
    let p2 = pages::create(&v.conn, None, "P2", "document").unwrap();
    pages::save_content(&mut v.conn, &p1.id, &doc_with_images("", &[&f.id])).unwrap();
    pages::save_content(&mut v.conn, &p2.id, &doc_with_images("", &[&f.id])).unwrap();
    assert_eq!(files::ref_count(&v.conn, &f.id).unwrap(), 2);

    // P1 supprimée définitivement : P2 l'utilise encore.
    pages::trash(&v.conn, &p1.id).unwrap();
    trash::empty(&mut v).unwrap();
    assert!(path.is_file());
    assert_eq!(files::ref_count(&v.conn, &f.id).unwrap(), 1);

    // P2 à la corbeille : le fichier reste (la page peut être restaurée)…
    pages::trash(&v.conn, &p2.id).unwrap();
    assert!(path.is_file());
    assert!(trash::list(&v.conn).unwrap().files.is_empty());
    // …et disparaît quand la corbeille est vidée.
    trash::empty(&mut v).unwrap();
    assert!(!path.exists());
}

#[test]
fn unknown_file_ids_are_ignored_and_reported_as_nothing() {
    let (_dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "P", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("", &["deadbeef"])).unwrap();
    assert!(files::refs_of_page(&v.conn, &p.id).unwrap().is_empty());
}

#[test]
fn cleanup_detects_untracked_missing_and_broken_refs() {
    let (_dir, mut v) = new_vault();
    let f = files::import_bytes(&v, "a.png", &png(5)).unwrap();
    let p = pages::create(&v.conn, None, "Ma page", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("", &[&f.id])).unwrap();
    // Fichier supprimé à la main + fichier inconnu ajouté à la main.
    fs::remove_file(files::file_path(&v.files_dir(), &f)).unwrap();
    fs::write(v.root.join("files/images/intrus.jpg"), b"x").unwrap();

    let r = files::scan(&v).unwrap();
    assert_eq!(r.untracked_files, vec!["images/intrus.jpg"]);
    assert_eq!(r.missing_files.len(), 1);
    assert_eq!(r.broken_refs.len(), 1);
    assert_eq!(r.broken_refs[0].page_title, "Ma page");

    files::cleanup(&v).unwrap();
    assert!(!v.root.join("files/images/intrus.jpg").exists(), "fichier intrus mis de côté");
    assert!(files::scan(&v).unwrap().untracked_files.is_empty());
    // Ré-importer le même contenu répare la référence cassée.
    files::import_bytes(&v, "a.png", &png(5)).unwrap();
    assert!(files::scan(&v).unwrap().broken_refs.is_empty());
}

// ---------- Recherche ----------

#[test]
fn full_text_search_ignores_accents_trash_and_handles_prefixes() {
    let (_dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Recettes d'été", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("Gâteau au chocolat", &[])).unwrap();
    let q = pages::create(&v.conn, None, "Autre", "document").unwrap();
    pages::save_content(&mut v.conn, &q.id, &doc_with_images("rien à voir", &[])).unwrap();

    assert_eq!(search::search(&v.conn, "gateau", 10).unwrap()[0].page_id, p.id);
    assert_eq!(search::search(&v.conn, "ete", 10).unwrap()[0].page_id, p.id);
    assert_eq!(search::search(&v.conn, "choc", 10).unwrap().len(), 1);
    assert!(search::search(&v.conn, "  ", 10).unwrap().is_empty());
    assert!(search::search(&v.conn, "\"unbalanced", 10).is_ok());

    pages::rename(&v.conn, &q.id, "Carnet de voyage").unwrap();
    assert_eq!(search::search(&v.conn, "voyage", 10).unwrap()[0].page_id, q.id);

    pages::trash(&v.conn, &p.id).unwrap();
    assert!(search::search(&v.conn, "gateau", 10).unwrap().is_empty());
}

// ---------- Sauvegarde ----------

#[test]
fn backup_contains_db_and_files_and_rotates() {
    let (_dir, mut v) = new_vault();
    v.config.settings.backup.keep = 2;
    let f = files::import_bytes(&v, "a.png", &png(6)).unwrap();
    let p = pages::create(&v.conn, None, "P", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("", &[&f.id])).unwrap();

    let b = backup::create(&v).unwrap();
    let mut zip = zip::ZipArchive::new(fs::File::open(&b.path).unwrap()).unwrap();
    let names: Vec<String> = zip.file_names().map(String::from).collect();
    assert!(names.contains(&"vault.db".to_string()));
    assert!(names.contains(&"vault.json".to_string()));
    assert!(names.contains(&format!("files/images/{}.png", f.id)));
    let mut s = String::new();
    std::io::Read::read_to_string(&mut zip.by_name("carnet-backup.json").unwrap(), &mut s).unwrap();
    assert!(s.contains(&v.config.id));

    backup::create(&v).unwrap();
    backup::create(&v).unwrap();
    assert_eq!(backup::list(&v).unwrap().len(), 2, "rotation : 2 conservées");
}

#[test]
fn restore_brings_back_pages_and_files() {
    let (_dir, mut v) = new_vault();
    let f = files::import_bytes(&v, "a.png", &png(7)).unwrap();
    let p = pages::create(&v.conn, None, "Avant", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc_with_images("contenu sauvegardé", &[&f.id])).unwrap();
    let b = backup::create(&v).unwrap();

    // Après la sauvegarde : on supprime tout.
    pages::trash(&v.conn, &p.id).unwrap();
    trash::empty(&mut v).unwrap();
    let extra = pages::create(&v.conn, None, "Après", "document").unwrap();
    assert!(!files::file_path(&v.files_dir(), &f).exists());

    let (v, safety) = backup::restore(v, std::path::Path::new(&b.path)).unwrap();
    assert!(std::path::Path::new(&safety.path).is_file(), "sauvegarde de sécurité créée");
    assert_eq!(pages::get(&v.conn, &p.id).unwrap().title, "Avant");
    assert!(pages::get(&v.conn, &extra.id).is_err());
    assert!(files::file_path(&v.files_dir(), &f).is_file());
    assert_eq!(search::search(&v.conn, "sauvegarde", 5).unwrap().len(), 1);
}

#[test]
fn restore_rejects_foreign_archive() {
    let (dir, v) = new_vault();
    let bogus = dir.path().join("bogus.zip");
    {
        let mut z = zip::ZipWriter::new(fs::File::create(&bogus).unwrap());
        z.start_file("hello.txt", zip::write::SimpleFileOptions::default()).unwrap();
        std::io::Write::write_all(&mut z, b"hi").unwrap();
        z.finish().unwrap();
    }
    let root = v.root.clone();
    assert!(backup::restore(v, &bogus).is_err());
    // Le coffre est intact.
    assert!(Vault::open(&root).is_ok());
}

#[test]
fn snapshot_is_consistent_while_open() {
    let (dir, mut v) = new_vault();
    for i in 0..50 {
        let p = pages::create(&v.conn, None, &format!("Page {i}"), "document").unwrap();
        pages::save_content(&mut v.conn, &p.id, &doc_with_images("texte", &[])).unwrap();
    }
    let snap = dir.path().join("snap.db");
    backup::snapshot_db(&v.conn, &snap).unwrap();
    let c = rusqlite::Connection::open(&snap).unwrap();
    let n: i64 = c.query_row("SELECT COUNT(*) FROM pages", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 50);
}

#[test]
fn close_backup_only_when_something_changed() {
    use carnet_lib::state::{backup_on_close, AppState};
    let (dir, v) = new_vault();
    let state = AppState::new(dir.path().join("config.json"));
    backup_on_close(&state).unwrap(); // aucun coffre ouvert
    *state.vault.lock().unwrap() = Some(v);
    let count = || state.with_vault(|v| backup::list(v)).unwrap().len();

    backup_on_close(&state).unwrap();
    assert_eq!(count(), 1);
    // Fenêtre rouverte puis refermée, ou Carnet quitté, sans rien modifier.
    backup_on_close(&state).unwrap();
    assert_eq!(count(), 1);

    state.with_vault(|v| pages::create(&v.conn, None, "Page", "document").map(|_| ())).unwrap();
    backup_on_close(&state).unwrap();
    assert_eq!(count(), 2);

    state.with_vault(|v| {
        v.config.settings.backup.on_close = false;
        pages::create(&v.conn, None, "Autre", "document").map(|_| ())
    }).unwrap();
    backup_on_close(&state).unwrap();
    assert_eq!(count(), 2);
}
