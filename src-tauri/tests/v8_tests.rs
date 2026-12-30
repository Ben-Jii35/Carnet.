//! Tests V8 : catégories et propriétés de page.

use carnet_lib::agenda::{self, EventInput, TaskInput};
use carnet_lib::categories::{self, ItemType};
use carnet_lib::crypto::KdfParams;
use carnet_lib::{db, ical, locked, pages, trash, vault::Vault};
use serde_json::json;
use tempfile::TempDir;

const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V8").unwrap();
    (dir, v)
}

#[test]
fn v7_vault_migrates() {
    let (_dir, v) = new_vault();
    let p = pages::create(&v.conn, None, "Avant", "document").unwrap();
    v.conn
        .execute_batch("ALTER TABLE events DROP COLUMN reminder; ALTER TABLE tasks DROP COLUMN notes_secret; DROP INDEX idx_tasks_parent; ALTER TABLE tasks DROP COLUMN parent_id; ALTER TABLE tasks DROP COLUMN rrule; DROP TABLE page_versions; DROP TRIGGER trg_pages_categories; DROP TRIGGER trg_tasks_categories; DROP TRIGGER trg_events_categories; DROP TABLE page_property_values; DROP TABLE page_properties; DROP TABLE item_categories; DROP TABLE categories; DROP TABLE file_text; DROP TABLE ai_chats; DROP TABLE locked_values; PRAGMA user_version = 5;")
        .unwrap();
    let root = v.root.clone();
    drop(v);
    let v = Vault::open(&root).unwrap();
    assert_eq!(db::schema_version(&v.conn).unwrap(), db::SCHEMA_VERSION);
    assert_eq!(pages::get(&v.conn, &p.id).unwrap().title, "Avant");
    assert!(categories::list(&v.conn).unwrap().is_empty());
}

#[test]
fn categories_on_pages_tasks_events() {
    let (_dir, mut v) = new_vault();
    let work = categories::create(&v.conn, "Travail", None, None).unwrap();
    let home = categories::create(&v.conn, "Maison", Some("#448361"), None).unwrap();
    assert!(categories::create(&v.conn, "travail", None, None).unwrap_err().to_string().contains("existe déjà"));
    assert!(categories::create(&v.conn, "  ", None, None).is_err());
    assert!(categories::update(&v.conn, &home.id, "Maison", "rouge", None).is_err());

    let p = pages::create(&v.conn, None, "Projet", "document").unwrap();
    let t = agenda::task_create(&v.conn, &TaskInput { title: "Appeler".into(), notes: String::new(), done: false, priority: 0, due: None, page_id: None, parent_id: None, rrule: None }).unwrap();
    let cal = agenda::calendar_list(&v.conn).unwrap()[0].id.clone();
    let e = agenda::event_create(&v.conn, &EventInput { calendar_id: cal, title: "Réunion".into(), description: String::new(), location: String::new(), start: "2026-12-21T10:00:00".into(), end: None, all_day: false, rrule: None, page_id: None, reminder: None }).unwrap();

    categories::set_item(&mut v.conn, ItemType::Page, &p.id, &[work.id.clone(), home.id.clone()]).unwrap();
    categories::set_item(&mut v.conn, ItemType::Task, &t.id, &[work.id.clone()]).unwrap();
    categories::set_item(&mut v.conn, ItemType::Event, &e.id, &[work.id.clone()]).unwrap();
    assert!(categories::set_item(&mut v.conn, ItemType::Task, "inconnu", &[work.id.clone()]).is_err());
    assert!(categories::set_item(&mut v.conn, ItemType::Task, &t.id, &["inconnue".into()]).is_err());
    assert_eq!(categories::assignments(&v.conn, ItemType::Task).unwrap()[&t.id], vec![work.id.clone()], "un échec ne modifie rien");

    let c = categories::get(&v.conn, &work.id).unwrap();
    assert_eq!((c.pages, c.tasks, c.events), (1, 1, 1));
    assert_eq!(categories::assignments(&v.conn, ItemType::Page).unwrap()[&p.id].len(), 2);

    // Suppression des éléments : plus de rattachement orphelin.
    pages::trash(&v.conn, &p.id).unwrap();
    assert_eq!(categories::get(&v.conn, &work.id).unwrap().pages, 0, "la corbeille ne compte pas");
    trash::empty(&mut v).unwrap();
    agenda::task_delete(&v.conn, &t.id).unwrap();
    agenda::calendar_delete(&v.conn, &agenda::calendar_list(&v.conn).unwrap()[0].id).unwrap();
    let n: i64 = v.conn.query_row("SELECT COUNT(*) FROM item_categories", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 0);

    categories::delete(&v.conn, &work.id).unwrap();
    assert_eq!(categories::list(&v.conn).unwrap().len(), 1);
}

#[test]
fn ics_categories_roundtrip() {
    let (_dir, mut v) = new_vault();
    let ics = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nSUMMARY:Match\r\nDTSTART;VALUE=DATE:20261220\r\nCATEGORIES:Sport,Famille\r\nEND:VEVENT\r\nBEGIN:VTODO\r\nUID:t\r\nSUMMARY:Courses\r\nCATEGORIES:maison\r\nEND:VTODO\r\nEND:VCALENDAR\r\n";
    categories::create(&v.conn, "Maison", None, None).unwrap();
    let rep = agenda::import_ics(&mut v.conn, ics, "x").unwrap();
    let names: Vec<String> = categories::list(&v.conn).unwrap().into_iter().map(|c| c.name).collect();
    assert_eq!(names, vec!["Maison", "Sport", "Famille"], "« maison » réutilise « Maison »");
    let out = agenda::export_ics(&v.conn, &[rep.calendar_id.unwrap()], true).unwrap();
    let back = ical::parse(&out);
    assert_eq!(back.events[0].categories, vec!["Sport", "Famille"]);
    assert_eq!(back.todos[0].categories, vec!["Maison"]);
}

#[test]
fn page_properties_values_and_types() {
    let (_dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Lecture", "document").unwrap();
    let auteur = categories::property_create(&v.conn, "Auteur", "text", &json!({})).unwrap();
    let note = categories::property_create(&v.conn, "Note", "text", &json!({})).unwrap();
    let lu = categories::property_create(&v.conn, "Lu", "checkbox", &json!({})).unwrap();
    let etat = categories::property_create(&v.conn, "État", "select", &json!({"choices": [{"id": "a", "name": "À lire", "color": "gray"}]})).unwrap();
    assert!(categories::property_create(&v.conn, "auteur", "text", &json!({})).is_err());
    assert!(categories::property_create(&v.conn, "X", "formule", &json!({})).is_err());

    categories::set_page_value(&v.conn, &p.id, &auteur.id, &json!("Le Guin")).unwrap();
    categories::set_page_value(&v.conn, &p.id, &note.id, &json!("4,5")).unwrap();
    categories::set_page_value(&v.conn, &p.id, &lu.id, &json!(true)).unwrap();
    categories::set_page_value(&v.conn, &p.id, &etat.id, &json!("a")).unwrap();
    assert!(categories::set_page_value(&v.conn, &p.id, &etat.id, &json!("zz")).is_err());
    assert!(categories::set_page_value(&v.conn, &p.id, &lu.id, &json!("oui")).is_err());
    let url = categories::property_create(&v.conn, "Lien", "url", &json!({})).unwrap();
    assert!(categories::set_page_value(&v.conn, &p.id, &url.id, &json!("javascript:alert(1)")).is_err());

    // Changer de type convertit ce qui peut l'être, efface le reste.
    categories::property_update(&mut v.conn, &note.id, "Note", "number", &json!({})).unwrap();
    categories::property_update(&mut v.conn, &auteur.id, "Auteur", "date", &json!({})).unwrap();
    let vals = categories::page_values(&v.conn, &p.id).unwrap();
    assert_eq!(vals[&note.id], json!(4.5));
    assert!(!vals.contains_key(&auteur.id));
    assert_eq!(vals[&lu.id], json!(true));

    categories::set_page_value(&v.conn, &p.id, &lu.id, &serde_json::Value::Null).unwrap();
    assert!(!categories::page_values(&v.conn, &p.id).unwrap().contains_key(&lu.id));

    // Page verrouillée : pas de modification.
    locked::enable(&mut v, &p.id, "motdepasse", None, FAST).unwrap();
    assert!(categories::set_page_value(&v.conn, &p.id, &note.id, &json!(3)).is_err());

    categories::property_delete(&v.conn, &note.id).unwrap();
    assert!(!categories::page_values(&v.conn, &p.id).unwrap().contains_key(&note.id));
}

#[test]
fn icons_and_auto_colors() {
    let (_dir, v) = new_vault();
    let a = categories::create(&v.conn, "A", None, None).unwrap();
    let b = categories::create(&v.conn, "B", None, Some("briefcase")).unwrap();
    assert_eq!((a.icon.as_deref(), b.icon.as_deref()), (None, Some("briefcase")));
    assert_ne!(a.color, b.color);
    // La couleur libérée est reprise en premier.
    categories::delete(&v.conn, &a.id).unwrap();
    assert_eq!(categories::create(&v.conn, "C", None, None).unwrap().color, a.color);
    let b = categories::update(&v.conn, &b.id, "B", &b.color, None).unwrap();
    assert_eq!(b.icon, None, "retour à l'icône automatique");
    assert!(categories::update(&v.conn, &b.id, "B", &b.color, Some("<svg>")).is_err());
}

#[test]
fn classics_keep_existing_data() {
    let (_dir, mut v) = new_vault();
    let classics: categories::Classics = serde_json::from_value(json!({
        "categories": [{"name": "Travail", "color": "#2f7fc1", "icon": "briefcase"}, {"name": "Perso", "color": "#448361", "icon": null}],
        "properties": [
            {"name": "Statut", "type": "select", "options": {"choices": [{"id": "x", "name": "À faire", "color": "gray"}]}},
            {"name": "Échéance", "type": "date", "options": {}}
        ]
    })).unwrap();
    let mine = categories::property_create(&v.conn, "statut", "text", &json!({})).unwrap();
    let work = categories::create(&v.conn, "travail", Some("#c94335"), None).unwrap();
    assert_eq!(categories::add_classics(&mut v.conn, &classics, false).unwrap(), 2);
    assert_eq!(categories::get(&v.conn, &work.id).unwrap().color, "#c94335");
    let props = categories::properties(&v.conn).unwrap();
    assert_eq!(props.len(), 2);
    assert_eq!(props.iter().find(|p| p.id == mine.id).unwrap().kind, "text");
    assert_eq!(categories::add_classics(&mut v.conn, &classics, true).unwrap(), 0, "rien en double");

    // Un coffre déjà classé garde ses catégories, sauf demande explicite.
    for n in ["A", "B"] {
        categories::create(&v.conn, n, None, None).unwrap();
    }
    let perso = categories::list(&v.conn).unwrap().into_iter().find(|c| c.name == "Perso").unwrap();
    categories::delete(&v.conn, &perso.id).unwrap();
    assert_eq!(categories::add_classics(&mut v.conn, &classics, false).unwrap(), 0);
    assert_eq!(categories::add_classics(&mut v.conn, &classics, true).unwrap(), 1);
}
