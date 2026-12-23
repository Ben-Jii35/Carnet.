//! Tests V14 : copie complète d'une page ou d'une base, modèles, recherche d'événements, fin d'une répétition.

use carnet_lib::agenda::{self, EventInput};
use carnet_lib::categories::{self, ItemType};
use carnet_lib::{copy, databases, files, pages, search, vault::Vault};
use serde_json::json;
use std::collections::HashMap;
use tempfile::TempDir;

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V14").unwrap();
    (dir, v)
}

#[test]
fn a_copied_page_keeps_its_cover_categories_and_properties() {
    let (_d, mut v) = new_vault();
    let page = pages::create(&v.conn, None, "Voyage", "document").unwrap().id;
    let cover = files::import_bytes(&mut v, "mer.png", b"image").unwrap().id;
    pages::set_cover(&mut v.conn, &page, Some(&cover)).unwrap();
    pages::set_icon(&v.conn, &page, Some("🌊")).unwrap();
    let cat = categories::create(&v.conn, "Perso", None, None).unwrap().id;
    categories::set_item(&mut v.conn, ItemType::Page, &page, &[cat]).unwrap();
    let prop = categories::property_create(&v.conn, "Lieu", "text", &json!({})).unwrap().id;
    categories::set_page_value(&v.conn, &page, &prop, &json!("Brest")).unwrap();

    for copy in [copy::duplicate(&mut v.conn, &page).unwrap(), copy::from_template(&mut v.conn, &page, None, "Été").unwrap()] {
        assert_eq!(copy.cover_file.as_deref(), Some(cover.as_str()));
        assert_eq!(copy.icon.as_deref(), Some("🌊"));
        assert_eq!(categories::names_of(&v.conn, ItemType::Page, &copy.id).unwrap(), ["Perso"]);
        assert_eq!(categories::page_values(&v.conn, &copy.id).unwrap()[&prop], json!("Brest"));
    }
    // La couverture appartient aux trois pages : elle survit à l'originale.
    assert_eq!(files::ref_count(&v.conn, &cover).unwrap(), 3);
}

#[test]
fn a_copied_database_is_complete_and_independent() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Dépenses").unwrap();
    let id = db.page.id.clone();
    let price = databases::add_property(&v.conn, &id, "Prix", "number", &json!({})).unwrap().id;
    let link = databases::add_property(&v.conn, &id, "Lié à", "relation", &json!({ "databaseId": id })).unwrap().id;
    databases::add_view(&v.conn, &id, "Large", "table", &json!({ "widths": { &price: 240 }, "sorts": [{ "propertyId": price }] })).unwrap();
    let a = databases::add_row(&mut v.conn, &id, "Loyer", &HashMap::from([(price.clone(), json!(700))])).unwrap().page.id;
    databases::add_row(&mut v.conn, &id, "Charges", &HashMap::from([(link.clone(), json!([a]))])).unwrap();

    // Une fiche qui affiche sa propre base, sur la vue « Large ».
    let view = databases::get(&v.conn, &id).unwrap().views.iter().find(|x| x.name == "Large").unwrap().id.clone();
    let shown = |page: &str, view: &str| json!({ "type": "doc", "content": [{ "type": "databaseBlock", "attrs": { "pageId": page, "viewId": view, "label": "Dépenses" } }] });
    pages::save_content(&mut v.conn, &a, &shown(&id, &view)).unwrap();
    assert_eq!(pages::backlinks(&v.conn, &id).unwrap().iter().map(|p| p.id.as_str()).collect::<Vec<_>>(), [a.as_str()]);

    let copy = copy::duplicate(&mut v.conn, &id).unwrap();
    let new = databases::get(&v.conn, &copy.id).unwrap();
    assert_eq!(copy.title, "Dépenses (copie)");
    assert_eq!(new.rows.iter().map(|r| r.page.title.as_str()).collect::<Vec<_>>(), ["Loyer", "Charges"]);
    let prop = |name: &str| new.properties.iter().find(|p| p.name == name).unwrap();
    let (new_price, new_link) = (prop("Prix"), prop("Lié à"));
    assert_ne!(new_price.id, price);
    assert_eq!(new.rows[0].values[&new_price.id], json!(700));
    // Les liens internes visent la copie, pas l'originale.
    assert_eq!(new_link.options["databaseId"], json!(copy.id));
    assert_eq!(new.rows[1].values[&new_link.id], json!([new.rows[0].page.id]));
    let wide = new.views.iter().find(|x| x.name == "Large").unwrap();
    assert_eq!(pages::get_content(&v.conn, &new.rows[0].page.id).unwrap().data, shown(&copy.id, &wide.id));
    assert_eq!(wide.config, json!({ "widths": { &new_price.id: 240 }, "sorts": [{ "propertyId": new_price.id }] }));
    assert_eq!(search::search(&v.conn, "700", 10).unwrap().len(), 2);

    databases::set_value(&v.conn, &new.rows[0].page.id, &new_price.id, &json!(1)).unwrap();
    assert_eq!(databases::get(&v.conn, &id).unwrap().rows[0].values[&price], json!(700));

    // Une fiche dupliquée garde ses valeurs.
    let row = copy::duplicate(&mut v.conn, &a).unwrap();
    let rows = databases::get(&v.conn, &id).unwrap().rows;
    assert_eq!(rows.iter().find(|r| r.page.id == row.id).unwrap().values[&price], json!(700));
}

fn event(cal: &str, title: &str, start: String, rrule: Option<&str>) -> EventInput {
    serde_json::from_value(json!({
        "calendarId": cal, "title": title, "location": "", "description": "",
        "allDay": true, "start": start, "end": null, "rrule": rrule, "pageId": null
    }))
    .unwrap()
}

#[test]
fn events_are_found_without_accents_next_date_first() {
    let (_d, v) = new_vault();
    let cal = agenda::calendar_create(&v.conn, "Perso").unwrap().id;
    let day = |n: i64| (chrono::Local::now().date_naive() + chrono::Duration::days(n)).format("%Y-%m-%d").to_string();
    for (title, start, rrule) in [("Réunion passée", day(-2), None), ("Réunion lointaine", day(40), None), ("Réunion hebdo", day(-7 * 10 + 3), Some("FREQ=WEEKLY")), ("Dentiste", day(1), None)] {
        agenda::event_create(&v.conn, &event(&cal, title, start, rrule)).unwrap();
    }
    let found = agenda::search(&v.conn, "REUNION", 10).unwrap();
    assert_eq!(found.iter().map(|o| o.title.as_str()).collect::<Vec<_>>(), ["Réunion hebdo", "Réunion lointaine", "Réunion passée"]);
    assert_eq!(found[0].start, day(3));
    assert!(agenda::search(&v.conn, "  ", 10).unwrap().is_empty());
}

#[test]
fn a_series_stops_at_its_last_day() {
    let (_d, v) = new_vault();
    let cal = agenda::calendar_create(&v.conn, "Perso").unwrap().id;
    let rule = "FREQ=DAILY;INTERVAL=3;UNTIL=20270110";
    agenda::event_create(&v.conn, &event(&cal, "Cachet", "2027-01-01".into(), Some(rule))).unwrap();
    let days: Vec<_> = agenda::range(&v.conn, "2026-12-01", "2027-03-01").unwrap().into_iter().map(|o| o.start).collect();
    assert_eq!(days, ["2027-01-01", "2027-01-04", "2027-01-07", "2027-01-10"]);
    assert!(agenda::event_create(&v.conn, &event(&cal, "Trop tard", "2027-02-01".into(), Some(rule))).is_err());

    let next = |due: &str| agenda::next_due(due, rule, "2027-01-01".parse().unwrap());
    assert_eq!(next("2027-01-07").as_deref(), Some("2027-01-10"));
    assert_eq!(next("2027-01-10"), None);
}

#[test]
fn page_property_choices_reach_databases() {
    let names = |c: &rusqlite::Connection, db: &str| -> Vec<String> {
        databases::get(c, db).unwrap().properties[0].options["choices"].as_array().unwrap().iter().map(|x| x["name"].as_str().unwrap().to_string()).collect()
    };
    let (_d, v) = new_vault();
    let mut c = v.conn;
    let db = databases::create(&mut c, None, "Projets").unwrap().page.id;
    let row = {
        let id = databases::get(&c, &db).unwrap().properties[0].options["choices"][2]["id"].clone();
        let prop = databases::get(&c, &db).unwrap().properties[0].id.clone();
        databases::add_row(&mut c, &db, "Fiche", &[(prop, id)].into()).unwrap()
    };
    let opts = |list: &[(&str, &str, &str)]| json!({ "choices": list.iter().map(|(i, n, col)| json!({ "id": i, "name": n, "color": col })).collect::<Vec<_>>() });
    let p = categories::property_create(&c, "statut", "select", &opts(&[("1", "À faire", "gray"), ("2", "En attente", "orange"), ("3", "Terminé", "green")])).unwrap();
    assert_eq!(p.missing, ["En attente"]);
    assert_eq!(names(&c, &db), ["À faire", "En cours", "Terminé"]);
    assert!(categories::property_push(&mut c, &p.id).unwrap().missing.is_empty());
    assert_eq!(names(&c, &db), ["À faire", "En cours", "Terminé", "En attente"]);

    // Ajouté, renommé et recoloré : la base suit. Retiré : elle garde le sien, et la valeur de la fiche.
    categories::property_update(&mut c, &p.id, "statut", "select", &opts(&[("1", "À prévoir", "gray"), ("2", "En attente", "red"), ("4", "Annulé", "pink")])).unwrap();
    assert_eq!(names(&c, &db), ["À prévoir", "En cours", "Terminé", "En attente", "Annulé"]);
    let base = databases::get(&c, &db).unwrap();
    assert_eq!(base.properties[0].options["choices"][3]["color"], "red");
    assert_eq!(base.rows[0].values, row.values);

    // Une nouvelle base part des mêmes choix.
    let other = databases::create(&mut c, None, "Autre").unwrap().page.id;
    assert_eq!(names(&c, &other), ["À prévoir", "En attente", "Annulé"]);
}

#[test]
fn a_reminder_follows_its_event() {
    let (_d, mut v) = new_vault();
    let cal = agenda::calendar_create(&v.conn, "Perso").unwrap().id;
    let mut input = event(&cal, "Anniversaire", "2027-05-04".into(), None);
    input.reminder = Some(900); // la veille à 9 h
    let e = agenda::event_create(&v.conn, &input).unwrap();
    assert_eq!(agenda::range(&v.conn, "2027-05-01", "2027-06-01").unwrap()[0].reminder, Some(900));

    let ics = agenda::export_ics(&v.conn, &[], false).unwrap();
    assert!(ics.contains("TRIGGER:-PT900M"));
    let back = agenda::import_ics(&mut v.conn, &ics, "Copie").unwrap().calendar_id.unwrap();
    let copy = agenda::range(&v.conn, "2027-05-01", "2027-06-01").unwrap().into_iter().find(|o| o.calendar_id == back).unwrap();
    assert_eq!(copy.reminder, Some(900));

    input.reminder = Some(-1);
    agenda::event_update(&v.conn, &e.id, &input).unwrap();
    assert!(!agenda::export_ics(&v.conn, &[cal], false).unwrap().contains("VALARM"));
    // « Annuler » rend aussi l'ancien rappel.
    assert_eq!(agenda::event_restore(&mut v.conn, &e, &[]).unwrap().reminder, Some(900));
}
