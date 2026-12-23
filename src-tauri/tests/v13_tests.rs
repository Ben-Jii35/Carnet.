//! Tests V13 : une page récupérée d'une sauvegarde, images gardées pour l'historique, une seule date d'une série modifiée, export du coffre.

use carnet_lib::agenda::{self, EventInput};
use carnet_lib::categories::{self, ItemType};
use carnet_lib::crypto::KdfParams;
use carnet_lib::markdown::{self, ExportEntry};
use carnet_lib::backup_lock::Protection;
use carnet_lib::backup_pages::{OpenBackup, PageState};
use carnet_lib::{backup, databases, files, locked, pages, trash, vault::Vault, versions};
use serde_json::json;
use tempfile::TempDir;

const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V13").unwrap();
    (dir, v)
}

fn with_image(id: &str) -> serde_json::Value {
    json!({"type": "doc", "content": [{"type": "image", "attrs": {"fileId": id}}]})
}

fn blank() -> serde_json::Value {
    json!({"type": "doc", "content": [{"type": "paragraph"}]})
}

/// Une page dont l'image n'est plus que dans l'historique. Renvoie la page, le fichier et son chemin.
fn image_in_history(v: &mut Vault, bytes: &[u8]) -> (String, String, std::path::PathBuf) {
    let page = pages::create(&v.conn, None, "Plan", "document").unwrap().id;
    let img = files::import_bytes(v, "plan.png", bytes).unwrap();
    let path = files::file_path(&v.files_dir(), &img);
    pages::save_content(&mut v.conn, &page, &with_image(&img.id)).unwrap();
    pages::save_content(&mut v.conn, &page, &blank()).unwrap();
    assert_eq!(versions::list(&v.conn, &page).unwrap().len(), 1);
    (page, img.id, path)
}

#[test]
fn image_of_an_old_version_survives_the_trash() {
    let (_d, mut v) = new_vault();
    let (page, img, path) = image_in_history(&mut v, b"image");
    // Version enregistrée avant la migration : la liste des fichiers se complète toute seule.
    v.conn.execute("UPDATE page_versions SET files = NULL", []).unwrap();

    assert!(trash::list(&v.conn).unwrap().files.is_empty());
    trash::empty(&mut v).unwrap();
    files::cleanup(&v).unwrap();
    assert!(path.is_file());

    let version = versions::list(&v.conn, &page).unwrap()[0].id;
    versions::restore(&mut v.conn, version).unwrap();
    assert_eq!(files::ref_count(&v.conn, &img).unwrap(), 1);

    // La page supprimée pour de bon, plus rien ne la retient.
    pages::trash(&v.conn, &page).unwrap();
    trash::empty(&mut v).unwrap();
    assert!(!path.exists());
}

#[test]
fn locking_a_page_erases_the_images_of_its_history() {
    let (_d, mut v) = new_vault();
    let (page, _, path) = image_in_history(&mut v, b"secret");
    let (_, _, shared) = image_in_history(&mut v, b"autre");
    locked::enable(&mut v, &page, "cheval pile agrafe", None, FAST).unwrap();
    assert!(!path.exists());
    assert!(shared.is_file());
}

fn weekly(cal: &str) -> EventInput {
    EventInput {
        calendar_id: cal.into(),
        title: "Yoga".into(),
        description: String::new(),
        location: "Salle 2".into(),
        start: "2026-12-01T18:00:00".into(),
        end: Some("2026-12-01T19:00:00".into()),
        all_day: false,
        rrule: Some("FREQ=WEEKLY".into()),
        page_id: None,
        reminder: None,
    }
}

#[test]
fn one_date_of_a_series_changes_alone() {
    let (_d, mut v) = new_vault();
    let cal = agenda::calendar_create(&v.conn, "Perso").unwrap().id;
    let series = agenda::event_create(&v.conn, &weekly(&cal)).unwrap();
    let cat = categories::create(&v.conn, "Sport", None, None).unwrap().id;
    categories::set_item(&mut v.conn, ItemType::Event, &series.id, &[cat.clone()]).unwrap();

    let moved = EventInput { start: "2026-12-09T20:00:00".into(), end: Some("2026-12-09T21:30:00".into()), ..weekly(&cal) };
    let single = agenda::event_detach(&mut v.conn, &series.id, "2026-12-08T18:00:00", &moved).unwrap();
    assert_eq!(single.rrule, None);
    assert_eq!(categories::assignments(&v.conn, ItemType::Event).unwrap()[&single.id], [cat]);
    let starts = |v: &Vault| agenda::range(&v.conn, "2026-12-01", "2026-12-20").unwrap().into_iter().map(|o| o.start).collect::<Vec<_>>();
    assert_eq!(starts(&v), ["2026-12-01T18:00:00", "2026-12-09T20:00:00", "2026-12-15T18:00:00"]);

    // La série avance d'une heure : la date modifiée ne revient pas en double.
    let later = EventInput { start: "2026-12-01T17:00:00".into(), end: Some("2026-12-01T18:00:00".into()), ..weekly(&cal) };
    agenda::event_update(&v.conn, &series.id, &later).unwrap();
    assert_eq!(starts(&v), ["2026-12-01T17:00:00", "2026-12-09T20:00:00", "2026-12-15T17:00:00"]);

    // Un événement simple n'a pas de « seule date », et un refus ne change rien.
    assert!(agenda::event_detach(&mut v.conn, &single.id, "2026-12-09T20:00:00", &moved).is_err());
    let bad = EventInput { title: " ".into(), ..moved };
    assert!(agenda::event_detach(&mut v.conn, &series.id, "2026-12-15T17:00:00", &bad).is_err());
    assert_eq!(starts(&v).len(), 3);
}

#[test]
fn export_writes_tables_and_drawings_as_they_are() {
    let (d, v) = new_vault();
    let img = files::import_bytes(&v, "a.png", b"image").unwrap();
    let link = format!("![x](carnet-file:{})", img.id);
    let out = d.path().join("export");
    let entry = |path: &str, content: &str| ExportEntry { path: path.into(), content: content.into() };
    let n = markdown::export_many(&v, &out, &[entry("Notes/Page.md", &link), entry("Notes/Base.csv", &link), entry("Dessin.svg", "<svg/>")]).unwrap();
    assert_eq!(n, 3);
    let read = |p: &str| std::fs::read_to_string(out.join(p)).unwrap();
    assert!(read("Notes/Page.md").starts_with("![x](../assets/"));
    assert_eq!(read("Notes/Base.csv"), link);
    assert_eq!(read("Dessin.svg"), "<svg/>");
}

#[test]
fn one_page_comes_back_from_a_backup() {
    let (_d, mut v) = new_vault();
    let folder = pages::create(&v.conn, None, "Voyages", "folder").unwrap().id;
    let lost = pages::create(&v.conn, Some(&folder), "Rome", "document").unwrap().id;
    let img = files::import_bytes(&v, "carte.png", b"carte").unwrap();
    let path = files::file_path(&v.files_dir(), &img);
    pages::save_content(&mut v.conn, &lost, &with_image(&img.id)).unwrap();
    pages::set_icon(&v.conn, &lost, Some("🏛")).unwrap();
    let kept = pages::create(&v.conn, None, "Courses", "document").unwrap().id;
    pages::save_content(&mut v.conn, &kept, &with_image("aucune")).unwrap();
    let secret = pages::create(&v.conn, None, "Secret", "document").unwrap().id;
    locked::enable(&mut v, &secret, "cheval pile agrafe", None, FAST).unwrap();
    databases::create(&mut v.conn, None, "Livres").unwrap();
    // Archive protégée, dont la clé n'est plus dans le coffre.
    v.config.backup_lock = Some(Protection::new("agrafe pile cheval", FAST).unwrap());
    let archive = std::path::PathBuf::from(backup::create(&v).unwrap().path);
    v.config.backup_lock = None;

    // La page et son image sont effacées pour de bon ; l'autre change.
    pages::trash(&v.conn, &lost).unwrap();
    trash::empty(&mut v).unwrap();
    assert!(!path.exists());
    pages::save_content(&mut v.conn, &kept, &blank()).unwrap();

    assert!(OpenBackup::open(&v, &archive, None).is_err());
    assert!(!v.root.join(".backup-pages").exists());
    let b = OpenBackup::open(&v, &archive, Some("agrafe pile cheval")).unwrap();
    let mut list: Vec<_> = b.list(&v).unwrap().into_iter().map(|p| (p.title, p.parents, p.state)).collect();
    list.sort_by(|a, b| a.0.cmp(&b.0));
    assert_eq!(list, [("Courses".into(), vec![], PageState::Changed), ("Rome".into(), vec!["Voyages".to_string()], PageState::Missing)]);
    assert_eq!(b.content(&lost).unwrap().data, with_image(&img.id));
    assert!(b.content(&secret).is_err());

    let back = b.restore(&mut v, &lost).unwrap();
    assert_eq!((back.title.as_str(), back.icon.as_deref(), back.parent_id.as_deref()), ("Rome", Some("🏛"), Some(folder.as_str())));
    assert_eq!(std::fs::read(&path).unwrap(), b"carte");
    assert_eq!(files::ref_count(&v.conn, &img.id).unwrap(), 1);

    // Une page encore là n'est pas remplacée.
    let copy = b.restore(&mut v, &kept).unwrap();
    assert_eq!(copy.title, "Courses (récupérée)");
    assert_eq!(pages::get_content(&v.conn, &kept).unwrap().data, blank());

    drop(b);
    assert!(!v.root.join(".backup-pages").exists());
}
