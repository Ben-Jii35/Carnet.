//! Tests V12 : événement supprimé puis rétabli, versions d'un dessin, filtres de recherche,
//! sauvegardes protégées par mot de passe.

use carnet_lib::agenda::{self, EventInput};
use carnet_lib::backup_lock::{self, Protection};
use carnet_lib::categories::{self, ItemType};
use carnet_lib::crypto::KdfParams;
use carnet_lib::search::{search_filtered, Filters};
use carnet_lib::{backup, pages, vault::Vault, versions};
use serde_json::json;
use std::path::Path;
use tempfile::TempDir;

const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };
const PASSWORD: &str = "cheval pile agrafe";

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V12").unwrap();
    (dir, v)
}

fn text(s: &str) -> serde_json::Value {
    json!({"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": s}]}]})
}

#[test]
fn deleted_series_comes_back_identical() {
    let (_d, mut v) = new_vault();
    let cal = agenda::calendar_create(&v.conn, "Perso").unwrap().id;
    let input = EventInput {
        calendar_id: cal,
        title: "Yoga".into(),
        description: "Tapis".into(),
        location: "Salle 2".into(),
        start: "2026-12-01T18:00:00".into(),
        end: Some("2026-12-01T19:00:00".into()),
        all_day: false,
        rrule: Some("FREQ=WEEKLY".into()),
        page_id: None,
        reminder: None,
    };
    let e = agenda::event_create(&v.conn, &input).unwrap();
    let e = agenda::event_skip_occurrence(&v.conn, &e.id, "2026-12-08T18:00:00").unwrap();
    let cat = categories::create(&v.conn, "Sport", None, None).unwrap().id;
    categories::set_item(&mut v.conn, ItemType::Event, &e.id, &[cat.clone()]).unwrap();
    let count = |v: &Vault| agenda::range(&v.conn, "2026-12-01", "2027-01-01").unwrap().len();
    assert_eq!(count(&v), 4);

    agenda::event_delete(&v.conn, &e.id).unwrap();
    assert_eq!(count(&v), 0);
    let back = agenda::event_restore(&mut v.conn, &e, &[cat.clone()]).unwrap();
    assert_eq!((back.id, back.uid, back.exdates), (e.id.clone(), e.uid.clone(), e.exdates.clone()));
    assert_eq!(count(&v), 4);
    assert_eq!(categories::assignments(&v.conn, ItemType::Event).unwrap()[&e.id], [cat.clone()]);

    // Une seule date retirée : « Annuler » la remet.
    agenda::event_skip_occurrence(&v.conn, &e.id, "2026-12-15T18:00:00").unwrap();
    assert_eq!(count(&v), 3);
    agenda::event_restore(&mut v.conn, &e, &[cat]).unwrap();
    assert_eq!(count(&v), 4);
}

#[test]
fn drawing_without_text_is_versioned() {
    let (_d, mut v) = new_vault();
    let shape = |n: i64, deleted: bool| json!({"elements": [{"id": "r", "type": "rectangle", "x": n, "isDeleted": deleted}], "appState": {}, "files": {}});
    let p = pages::create(&v.conn, None, "Plan", "drawing").unwrap().id;
    pages::save_content(&mut v.conn, &p, &shape(1, false)).unwrap();
    assert!(versions::list(&v.conn, &p).unwrap().is_empty(), "un dessin vide ne se garde pas");
    pages::save_content(&mut v.conn, &p, &shape(2, false)).unwrap();
    let list = versions::list(&v.conn, &p).unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(versions::get(&v.conn, list[0].id).unwrap().data["elements"][0]["x"], 1);

    let erased = pages::create(&v.conn, None, "Effacé", "drawing").unwrap().id;
    pages::save_content(&mut v.conn, &erased, &shape(1, true)).unwrap();
    pages::save_content(&mut v.conn, &erased, &shape(2, false)).unwrap();
    assert!(versions::list(&v.conn, &erased).unwrap().is_empty());

    // Une page qui n'a qu'un bloc sans texte (séparateur) est gardée, une page vide non.
    let rule = pages::create(&v.conn, None, "Trait", "document").unwrap().id;
    pages::save_content(&mut v.conn, &rule, &json!({"type": "doc", "content": [{"type": "horizontalRule"}]})).unwrap();
    pages::save_content(&mut v.conn, &rule, &text("suite")).unwrap();
    assert_eq!(versions::list(&v.conn, &rule).unwrap().len(), 1);
}

#[test]
fn search_filters_combine() {
    let (_d, mut v) = new_vault();
    let a = pages::create(&v.conn, None, "Jardin", "document").unwrap().id;
    let b = pages::create(&v.conn, None, "Jardin du bas", "database").unwrap().id;
    let cat = categories::create(&v.conn, "Maison", None, None).unwrap().id;
    categories::set_item(&mut v.conn, ItemType::Page, &a, &[cat.clone()]).unwrap();
    v.conn.execute("UPDATE pages SET updated_at = 1000 WHERE id = ?1", [&b]).unwrap();
    let ids = |f: Filters| -> Vec<String> { search_filtered(&v.conn, "jardin", &f, 30).unwrap().into_iter().map(|h| h.page_id).collect() };
    assert_eq!(ids(Filters::default()).len(), 2);
    assert_eq!(ids(Filters { kind: Some("database".into()), ..Default::default() }), [b.clone()]);
    assert_eq!(ids(Filters { category: Some(cat.clone()), ..Default::default() }), [a.clone()]);
    assert_eq!(ids(Filters { since: Some(2000), ..Default::default() }), [a.clone()]);
    assert!(ids(Filters { kind: Some("database".into()), category: Some(cat), since: None }).is_empty());
}

#[test]
fn protected_backup_needs_its_password() {
    let (d, mut v) = new_vault();
    let out = d.path().join("cloud");
    std::fs::create_dir(&out).unwrap();
    v.config.settings.backup.directory = Some(out.to_string_lossy().into_owned());
    let p = pages::create(&v.conn, None, "Secret", "document").unwrap().id;
    pages::save_content(&mut v.conn, &p, &text("Formule confidentielle")).unwrap();
    let clear = backup::create(&v).unwrap();
    assert!(!clear.protected);

    assert!(Protection::new("court", FAST).is_err());
    v.config.backup_lock = Some(Protection::new(PASSWORD, FAST).unwrap());
    v.save_config().unwrap();
    let b = backup::create(&v).unwrap();
    assert!(b.protected && b.file_name.ends_with(".carnet"));
    assert_eq!(backup::list(&v).unwrap().len(), 2, "les deux formats sont listés");
    let raw = std::fs::read(&b.path).unwrap();
    for clue in [&b"vault.db"[..], b"Secret", b"PK\x03\x04"] {
        assert!(!raw.windows(clue.len()).any(|w| w == clue), "du clair dans l'archive");
    }
    // Rien ne traîne, ni dans le dossier choisi ni dans le coffre.
    assert_eq!(std::fs::read_dir(&out).unwrap().count(), 2);
    assert!(!v.root.join(".backup-tmp").exists());

    // Ce coffre a la clé : pas de mot de passe à demander.
    let archive = Path::new(&b.path);
    assert!(!backup_lock::needs_password(archive, v.config.backup_lock.as_ref()).unwrap());
    pages::rename(&v.conn, &p, "Changé").unwrap();
    let (v, _) = backup::restore(v, archive).unwrap();
    assert_eq!(pages::get(&v.conn, &p).unwrap().title, "Secret");
    assert!(v.info().backup_protected, "la protection survit à la restauration");

    // Autre ordinateur : sans le bon mot de passe, le coffre en place ne bouge pas.
    let other = Vault::create(d.path(), "Autre").unwrap();
    let root = other.root.clone();
    assert!(backup_lock::needs_password(archive, None).unwrap());
    assert!(backup::restore(other, archive).err().unwrap().to_string().contains("mot de passe"));
    let other = Vault::open(&root).unwrap();
    assert_eq!(backup::restore_with(other, archive, Some("mauvais mot")).err().unwrap().to_string(), "Mot de passe incorrect");
    let other = Vault::open(&root).unwrap();
    let (other, _) = backup::restore_with(other, archive, Some(PASSWORD)).unwrap();
    assert_eq!(pages::get(&other.conn, &p).unwrap().title, "Secret");
    assert!(!other.root.join(".restore-archive").exists());
}

#[test]
fn damaged_protected_backup_is_refused() {
    let (d, _v) = new_vault();
    let lock = Protection::new(PASSWORD, FAST).unwrap();
    let (src, enc, out) = (d.path().join("a"), d.path().join("a.carnet"), d.path().join("b"));
    // Plusieurs blocs, un fichier vide et une taille exactement multiple d'un bloc.
    for size in [0usize, 5, 1024 * 1024, 2 * 1024 * 1024 + 17] {
        let data: Vec<u8> = (0..size).map(|i| (i % 251) as u8).collect();
        std::fs::write(&src, &data).unwrap();
        backup_lock::encrypt(&src, &enc, &lock).unwrap();
        backup_lock::decrypt(&enc, &out, Some(PASSWORD), None).unwrap();
        assert!(std::fs::read(&out).unwrap() == data, "{size}");
    }
    let raw = std::fs::read(&enc).unwrap();
    let refused = |bytes: &[u8]| {
        std::fs::write(&enc, bytes).unwrap();
        backup_lock::decrypt(&enc, &out, Some(PASSWORD), None).is_err()
    };
    let last_block = 17 + 24 + 16 + 4;
    assert!(refused(&raw[..raw.len() - 1]), "coupé dans un bloc");
    assert!(refused(&raw[..raw.len() - last_block]), "dernier bloc manquant");
    let mut flipped = raw.clone();
    let mid = flipped.len() / 2;
    flipped[mid] ^= 1;
    assert!(refused(&flipped), "octet changé");
}
