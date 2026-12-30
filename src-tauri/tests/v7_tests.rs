//! Tests V7 : dossiers, tâches, calendriers et iCalendar.

use carnet_lib::agenda::{self, EventInput, TaskInput};
use carnet_lib::crypto::KdfParams;
use carnet_lib::{db, ical, locked, pages, trash, vault::Vault};
use tempfile::TempDir;

const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V7").unwrap();
    (dir, v)
}

fn task(title: &str, due: Option<&str>) -> TaskInput {
    TaskInput { title: title.into(), notes: String::new(), done: false, priority: 0, due: due.map(String::from), page_id: None, parent_id: None, rrule: None }
}

fn event(cal: &str, title: &str, start: &str, end: Option<&str>, all_day: bool, rrule: Option<&str>) -> EventInput {
    EventInput {
        calendar_id: cal.into(),
        title: title.into(),
        description: String::new(),
        location: String::new(),
        start: start.into(),
        end: end.map(String::from),
        all_day,
        rrule: rrule.map(String::from),
        page_id: None,
        reminder: None,
    }
}

#[test]
fn v6_vault_migrates_to_agenda_schema() {
    let (_dir, v) = new_vault();
    let p = pages::create(&v.conn, None, "Avant", "document").unwrap();
    v.conn
        .execute_batch("DROP TABLE page_versions; DROP TRIGGER trg_pages_categories; DROP TRIGGER trg_tasks_categories; DROP TRIGGER trg_events_categories; DROP TABLE page_property_values; DROP TABLE page_properties; DROP TABLE item_categories; DROP TABLE categories; DROP TABLE events; DROP TABLE calendars; DROP TABLE tasks; DROP TABLE file_text; DROP TABLE ai_chats; DROP TABLE locked_values; PRAGMA user_version = 4;")
        .unwrap();
    let root = v.root.clone();
    drop(v);
    let v = Vault::open(&root).unwrap();
    assert_eq!(db::schema_version(&v.conn).unwrap(), db::SCHEMA_VERSION);
    assert_eq!(pages::get(&v.conn, &p.id).unwrap().title, "Avant");
    assert!(agenda::task_list(&v.conn).unwrap().is_empty());
    let cals = agenda::calendar_list(&v.conn).unwrap();
    assert_eq!(cals.len(), 1);
    assert_eq!(cals[0].name, "Personnel");
}

#[test]
fn folders_hold_pages_and_cannot_be_locked() {
    let (_dir, mut v) = new_vault();
    let f = pages::create(&v.conn, None, "Projets", "folder").unwrap();
    assert_eq!(f.kind, "folder");
    let p = pages::create(&v.conn, None, "Idée", "document").unwrap();
    pages::move_page(&v.conn, &p.id, Some(&f.id), 0).unwrap();
    assert_eq!(pages::get(&v.conn, &p.id).unwrap().parent_id.as_deref(), Some(f.id.as_str()));
    let err = locked::enable(&mut v, &f.id, "motdepasse", None, FAST).unwrap_err();
    assert!(err.to_string().contains("dossier"));
    assert!(pages::create(&v.conn, None, "x", "nimporte").is_err());
}

#[test]
fn tasks_lifecycle_and_page_link() {
    let (_dir, mut v) = new_vault();
    let page = pages::create(&v.conn, None, "Courses", "document").unwrap();
    let mut input = task("Acheter du pain", Some("2026-12-20"));
    input.page_id = Some(page.id.clone());
    let t = agenda::task_create(&v.conn, &input).unwrap();
    assert!(!t.done && t.completed_at.is_none());
    let _later = agenda::task_create(&v.conn, &task("Sans date", None)).unwrap();
    let _early = agenda::task_create(&v.conn, &task("Urgent", Some("2026-12-19T09:00:00"))).unwrap();
    let order: Vec<String> = agenda::task_list(&v.conn).unwrap().into_iter().map(|t| t.title).collect();
    assert_eq!(order, vec!["Urgent", "Acheter du pain", "Sans date"]);

    input.done = true;
    let done = agenda::task_update(&v.conn, &t.id, &input).unwrap();
    assert!(done.done && done.completed_at.is_some());
    assert!(agenda::task_create(&v.conn, &task("  ", None)).is_err());
    assert!(agenda::task_create(&v.conn, &task("x", Some("demain"))).is_err());

    // La page supprimée définitivement : la tâche reste, sans lien.
    pages::trash(&v.conn, &page.id).unwrap();
    trash::empty(&mut v).unwrap();
    let t2 = agenda::task_get(&v.conn, &t.id).unwrap();
    assert!(t2.page_id.is_none());

    assert_eq!(agenda::task_clear_done(&v.conn).unwrap(), 1);
    assert_eq!(agenda::task_list(&v.conn).unwrap().len(), 2);
}

#[test]
fn events_range_recurrence_and_skip() {
    let (_dir, v) = new_vault();
    let cal = agenda::calendar_list(&v.conn).unwrap()[0].id.clone();
    let day = agenda::event_create(&v.conn, &event(&cal, "Congés", "2026-12-21", None, true, None)).unwrap();
    assert_eq!(day.end.as_deref(), Some("2026-12-22"), "fin exclusive par défaut");
    let weekly = agenda::event_create(
        &v.conn,
        &event(&cal, "Sport", "2026-12-01T18:00:00", Some("2026-12-01T19:00:00"), false, Some("FREQ=WEEKLY;BYDAY=TU,TH")),
    )
    .unwrap();
    let occ = agenda::range(&v.conn, "2026-12-01", "2026-12-15").unwrap();
    let sport: Vec<&str> = occ.iter().filter(|o| o.title == "Sport").map(|o| o.start.as_str()).collect();
    assert_eq!(sport, vec!["2026-12-01T18:00:00", "2026-12-03T18:00:00", "2026-12-08T18:00:00", "2026-12-10T18:00:00"]);
    assert!(occ.iter().all(|o| o.title != "Congés"));

    agenda::event_skip_occurrence(&v.conn, &weekly.id, "2026-12-08T18:00:00").unwrap();
    let occ = agenda::range(&v.conn, "2026-12-01", "2026-12-15").unwrap();
    assert_eq!(occ.iter().filter(|o| o.title == "Sport").count(), 3);

    let occ = agenda::range(&v.conn, "2026-12-21", "2026-12-22").unwrap();
    assert_eq!(occ[0].title, "Congés");
    assert!(occ[0].all_day);

    // Calendrier masqué : plus d'occurrences.
    let c = agenda::calendar_get(&v.conn, &cal).unwrap();
    agenda::calendar_update(&v.conn, &cal, &c.name, &c.color, false).unwrap();
    assert!(agenda::range(&v.conn, "2026-12-01", "2026-12-31").unwrap().is_empty());

    assert!(agenda::event_create(&v.conn, &event(&cal, "x", "2026-12-02T10:00:00", Some("2026-12-01T10:00:00"), false, None)).is_err());
    assert!(agenda::event_create(&v.conn, &event(&cal, "x", "2026-12-02", None, true, Some("FREQ=HOURLY"))).is_err());
}

const SAMPLE: &str = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Club\r\n\
BEGIN:VEVENT\r\nUID:serie@club\r\nSUMMARY:Entraînement\r\nDTSTART:20261201T190000\r\nDTEND:20261201T203000\r\nRRULE:FREQ=WEEKLY;COUNT=4\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:serie@club\r\nRECURRENCE-ID:20261208T190000\r\nSUMMARY:Entraînement (déplacé)\r\nDTSTART:20261209T190000\r\nDTEND:20261209T203000\r\nEND:VEVENT\r\n\
BEGIN:VTODO\r\nUID:todo@club\r\nSUMMARY:Payer la cotisation\r\nDUE;VALUE=DATE:20261215\r\nEND:VTODO\r\nEND:VCALENDAR\r\n";

#[test]
fn import_export_roundtrip_with_overrides() {
    let (_dir, mut v) = new_vault();
    let rep = agenda::import_ics(&mut v.conn, SAMPLE, "fichier").unwrap();
    assert_eq!((rep.events, rep.tasks), (2, 1));
    let cal = agenda::calendar_get(&v.conn, rep.calendar_id.as_deref().unwrap()).unwrap();
    assert_eq!(cal.name, "Club");
    assert!(!cal.read_only, "un import est modifiable");

    let occ = agenda::range(&v.conn, "2026-12-01", "2027-01-01").unwrap();
    let titles: Vec<(&str, &str)> = occ.iter().map(|o| (o.start.as_str(), o.title.as_str())).collect();
    assert_eq!(
        titles,
        vec![
            ("2026-12-01T19:00:00", "Entraînement"),
            ("2026-12-09T19:00:00", "Entraînement (déplacé)"),
            ("2026-12-15T19:00:00", "Entraînement"),
            ("2026-12-22T19:00:00", "Entraînement"),
        ]
    );

    // Réimporter met à jour la tâche au lieu de la dupliquer.
    agenda::import_ics(&mut v.conn, SAMPLE, "fichier").unwrap();
    assert_eq!(agenda::task_list(&v.conn).unwrap().len(), 1);

    let text = agenda::export_ics(&v.conn, &[cal.id.clone()], true).unwrap();
    let back = ical::parse(&text);
    assert_eq!(back.events.len(), 2);
    assert_eq!(back.todos[0].summary, "Payer la cotisation");
    assert_eq!(back.todos[0].due.as_deref(), Some("2026-12-15"));
    assert!(back.events.iter().any(|e| e.recurrence_id == "2026-12-08T19:00:00"));

    assert!(agenda::import_ics(&mut v.conn, "BEGIN:VCALENDAR\nEND:VCALENDAR", "vide").is_err());
}

#[test]
fn subscriptions_are_read_only_and_refreshable() {
    let (_dir, mut v) = new_vault();
    assert_eq!(agenda::normalize_url("webcal://exemple.org/cal.ics").unwrap(), "https://exemple.org/cal.ics");
    assert!(agenda::normalize_url("file:///etc/passwd").is_err());
    assert!(agenda::normalize_url("javascript:alert(1)").is_err());

    let cal = agenda::subscribe(&mut v.conn, "https://exemple.org/cal.ics", None, SAMPLE).unwrap();
    assert!(cal.read_only);
    assert_eq!(cal.event_count, 2);
    assert!(agenda::task_list(&v.conn).unwrap().is_empty(), "les tâches d'un abonnement ne sont pas importées");
    let ev_id = agenda::range(&v.conn, "2026-12-01", "2026-12-02").unwrap()[0].event_id.clone();
    assert!(agenda::event_delete(&v.conn, &ev_id).is_err());
    assert!(agenda::event_create(&v.conn, &event(&cal.id, "x", "2026-12-02", None, true, None)).is_err());

    let updated = SAMPLE.replace("COUNT=4", "COUNT=1").replace("Entraînement (déplacé)", "Annulé");
    let cal2 = agenda::refresh_subscription(&mut v.conn, &cal.id, &updated).unwrap();
    assert_eq!(cal2.event_count, 2);
    let occ = agenda::range(&v.conn, "2026-12-01", "2027-01-01").unwrap();
    assert_eq!(occ.len(), 2);
    assert!(agenda::refresh_subscription(&mut v.conn, &cal.id, "<html>").is_err());
    assert_eq!(agenda::calendar_get(&v.conn, &cal.id).unwrap().event_count, 2, "un échec ne vide pas le calendrier");

    agenda::calendar_delete(&v.conn, &cal.id).unwrap();
    let n: i64 = v.conn.query_row("SELECT COUNT(*) FROM events", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 0);
}
