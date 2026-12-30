//! Tests V16 (Carnet 1.6).

use carnet_lib::agenda::{self, TaskInput};
use carnet_lib::ai::{self, AiRequest, Role, Scope, Turn};
use carnet_lib::crypto::KdfParams;
use carnet_lib::{copy, databases, db, files, locked, pages, search, shared_lock, task_notes, trash, vault::Vault, versions};
use serde_json::json;
use std::collections::HashMap;
use tempfile::TempDir;

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V16").unwrap();
    (dir, v)
}

#[test]
fn the_calendar_gets_the_dates_of_living_rows_only() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Projets").unwrap();
    let (date, status) = (db.properties.iter().find(|p| p.kind == "date").unwrap().clone(), db.properties[0].clone());
    let mut row = |title: &str, day: serde_json::Value| {
        databases::add_row(&mut v.conn, &db.page.id, title, &HashMap::from([(date.id.clone(), day)])).unwrap().page.id
    };
    let site = row("Site", json!("2026-12-31"));
    row("Avant", json!("2026-12-01"));
    row("Lendemain", json!("2027-01-01"));
    row("Illisible", json!("bientôt"));
    let gone = row("Jetée", json!("2026-12-31"));
    pages::trash(&v.conn, &gone).unwrap();

    let found = databases::dates(&v.conn, "2026-12-28", "2027-01-01").unwrap();
    assert_eq!(found.len(), 1, "borne de fin exclue, corbeille et texte ignorés");
    assert_eq!((found[0].page_id.as_str(), found[0].date.as_str()), (site.as_str(), "2026-12-31"));
    assert_eq!((found[0].database_title.as_str(), found[0].property_name.as_str()), ("Projets", "Date"));

    let columns = databases::date_columns(&v.conn).unwrap();
    assert_eq!(columns.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), [date.id.as_str()]);
    assert_ne!(columns[0].id, status.id);

    pages::trash(&v.conn, &db.page.id).unwrap();
    assert!(databases::dates(&v.conn, "2026-01-01", "2028-01-01").unwrap().is_empty());
    assert!(databases::date_columns(&v.conn).unwrap().is_empty());
}

fn values(pairs: &[(&str, serde_json::Value)]) -> HashMap<String, serde_json::Value> {
    pairs.iter().map(|(k, v)| (k.to_string(), v.clone())).collect()
}

#[test]
fn a_database_brings_the_rows_its_reverse_and_rollup_columns_need() {
    let (_d, mut v) = new_vault();
    let clients = databases::create(&mut v.conn, None, "Clients").unwrap().page.id;
    let bills = databases::create(&mut v.conn, None, "Factures").unwrap().page.id;
    let amount = databases::add_property(&v.conn, &bills, "Montant", "number", &json!({})).unwrap();
    let client = databases::add_property(&v.conn, &bills, "Client", "relation", &json!({ "databaseId": clients })).unwrap();
    let dupre = databases::add_row(&mut v.conn, &clients, "Dupré", &HashMap::new()).unwrap().page.id;
    databases::add_row(&mut v.conn, &bills, "F1", &values(&[(&amount.id, json!(10)), (&client.id, json!([dupre]))])).unwrap();
    assert!(databases::get(&v.conn, &clients).unwrap().linked.is_empty(), "rien à lire sans colonne liée");

    let reverse = databases::add_property(&v.conn, &clients, "Factures", "reverse", &json!({ "databaseId": bills, "propertyId": client.id })).unwrap();
    databases::add_property(&v.conn, &clients, "Total", "rollup", &json!({ "relationId": reverse.id, "propertyId": amount.id, "total": "sum" })).unwrap();
    let db = databases::get(&v.conn, &clients).unwrap();
    assert_eq!(db.linked.len(), 1);
    assert_eq!((db.linked[0].page.id.as_str(), db.linked[0].rows.len()), (bills.as_str(), 1));
    assert!(db.linked[0].linked.is_empty());

    // La base liée jetée, la colonne se vide sans erreur.
    pages::trash(&v.conn, &bills).unwrap();
    assert!(databases::get(&v.conn, &clients).unwrap().linked.is_empty());
}

#[test]
fn row_templates_stay_out_of_the_rows_and_keep_their_values() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Réunions").unwrap();
    let date = db.properties.iter().find(|p| p.kind == "date").unwrap().id.clone();
    let row = databases::add_row(&mut v.conn, &db.page.id, "Point", &values(&[(&date, json!("2026-12-31"))])).unwrap().page.id;
    pages::save_content(&mut v.conn, &row, &json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Ordre du jour" }] }] })).unwrap();
    let template = copy::from_template(&mut v.conn, &row, Some(&db.page.id), "Modèle").unwrap().id;
    pages::set_template(&v.conn, &template, true).unwrap();

    let now = databases::get(&v.conn, &db.page.id).unwrap();
    assert_eq!(now.rows.iter().map(|r| r.page.title.as_str()).collect::<Vec<_>>(), ["Point"]);
    assert_eq!(now.templates.iter().map(|p| p.title.as_str()).collect::<Vec<_>>(), ["Modèle"]);
    assert_eq!(databases::dates(&v.conn, "2026-01-01", "2028-01-01").unwrap().len(), 1, "un modèle n'a pas d'échéance");

    let new = copy::from_template(&mut v.conn, &template, Some(&db.page.id), "Lundi").unwrap();
    assert!(!new.is_template);
    let got = databases::get(&v.conn, &db.page.id).unwrap();
    assert_eq!(got.rows.iter().find(|r| r.page.id == new.id).unwrap().values[&date], json!("2026-12-31"));
    // Une copie de la base garde ses modèles, toujours à part.
    let twin = copy::duplicate(&mut v.conn, &db.page.id).unwrap();
    let twin = databases::get(&v.conn, &twin.id).unwrap();
    assert_eq!((twin.rows.len(), twin.templates.len()), (2, 1));
}

#[test]
fn files_of_a_column_are_kept_searched_and_released() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Contrats").unwrap().page.id;
    let col = databases::add_property(&v.conn, &db, "Pièces", "file", &json!({})).unwrap();
    let f = files::import_bytes(&v, "bail signé.pdf", b"contenu").unwrap();
    let row = databases::add_row(&mut v.conn, &db, "Bail", &HashMap::new()).unwrap().page.id;
    let set = |v: &Vault, x: serde_json::Value| databases::set_value(&v.conn, &row, &col.id, &x).unwrap();
    let kept = |v: &Vault| files::ref_count(&v.conn, &f.id).unwrap() == 1 && files::list_orphans(&v.conn).unwrap().is_empty();
    let value = json!([{ "fileId": f.id, "name": "bail signé.pdf", "mime": "application/pdf" }]);

    set(&v, value.clone());
    assert!(kept(&v));
    assert_eq!(search::search(&v.conn, "signe", 5).unwrap()[0].page_id, row, "le nom du fichier se cherche");
    // Écrire dans la fiche ne fait pas perdre le fichier de sa colonne, ni vider la corbeille.
    pages::save_content(&mut v.conn, &row, &json!({ "type": "doc", "content": [{ "type": "paragraph" }] })).unwrap();
    trash::empty(&mut v).unwrap();
    assert!(kept(&v));
    // Une copie de la fiche le partage.
    let twin = copy::duplicate(&mut v.conn, &row).unwrap().id;
    assert_eq!(files::ref_count(&v.conn, &f.id).unwrap(), 2);
    pages::purge(&v.conn, &twin).unwrap();
    // Colonne supprimée puis remise par « Annuler ».
    databases::delete_property(&v.conn, &col.id).unwrap();
    assert_eq!(files::ref_count(&v.conn, &f.id).unwrap(), 0);
    databases::restore_property(&mut v.conn, &col, &HashMap::from([(row.clone(), value)])).unwrap();
    assert!(kept(&v));
    set(&v, json!(null));
    assert_eq!(files::list_orphans(&v.conn).unwrap().len(), 1);
}

fn text(t: &str) -> serde_json::Value {
    json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": t }] }] })
}

#[test]
fn exact_phrases_and_excluded_words() {
    let q = |s: &str| search::build_query(s);
    assert_eq!(q("bail 2026").unwrap(), "\"bail\"* AND \"2026\"*");
    assert_eq!(q("\"bail signé\" -brouillon").unwrap(), "(\"bail signé\") NOT (\"brouillon\"*)");
    assert_eq!(q("« bail signé »").unwrap(), "\"bail signé\"");
    assert_eq!(q("rendez-vous").unwrap(), "\"rendez-vous\"*", "un trait d'union n'exclut rien");
    assert_eq!(q("-12").unwrap(), "\"12\"*", "rien d'autre à chercher : on le cherche");
    assert_eq!(q("\"en cours de frap").unwrap(), "\"en\"* AND \"cours\"* AND \"de\"* AND \"frap\"*");
    assert!(q("  - \" « ").is_none());

    let (_d, mut v) = new_vault();
    for (title, body) in [("A", "Le bail signé par Léa"), ("B", "Un bail non signé"), ("C", "bail signé, brouillon")] {
        let p = pages::create(&v.conn, None, title, "document").unwrap().id;
        pages::save_content(&mut v.conn, &p, &text(body)).unwrap();
    }
    let titles = |s: &str| {
        let mut t: Vec<_> = search::search(&v.conn, s, 10).unwrap().into_iter().map(|h| h.title).collect();
        t.sort();
        t
    };
    assert_eq!(titles("bail signé"), ["A", "B", "C"]);
    assert_eq!(titles("\"bail signe\""), ["A", "C"]);
    assert_eq!(titles("bail -brouillon"), ["A", "B"]);
    assert_eq!(titles("\"bail signé\" -brouillon"), ["A"]);
}

#[test]
fn text_of_attached_files_is_found_until_the_page_is_locked() {
    let (_d, mut v) = new_vault();
    let f = files::import_bytes(&v, "notes de Marie.txt", "La chaudière fuit".as_bytes()).unwrap();
    let p = pages::create(&v.conn, None, "Maison", "document").unwrap().id;
    let doc = json!({ "type": "doc", "content": [{ "type": "fileBlock", "attrs": { "fileId": f.id, "name": "notes de Marie.txt" } }] });
    pages::save_content(&mut v.conn, &p, &doc).unwrap();
    let hit = search::search(&v.conn, "chaudiere", 5).unwrap();
    assert_eq!((hit[0].page_id.as_str(), hit[0].in_file), (p.as_str(), true));
    assert!(hit[0].snippet.contains("[[chaudière]]"));
    assert_eq!(search::search(&v.conn, "marie", 5).unwrap().len(), 1, "le nom du fichier aussi");

    // Fichier d'avant la 1.6 : son texte n'a jamais été lu.
    v.conn.execute("DELETE FROM file_text", []).unwrap();
    search::index_files(&v.conn, &p).unwrap();
    assert!(search::search(&v.conn, "chaudiere", 5).unwrap().is_empty());
    let id = files::next_unread(&v.conn).unwrap().unwrap();
    files::read_text(&v, &id).unwrap();
    assert!(files::next_unread(&v.conn).unwrap().is_none());
    assert_eq!(search::search(&v.conn, "chaudiere", 5).unwrap().len(), 1);

    ai::chat_set(&v.conn, &p, Some(&json!([{ "text": "La chaudière ?" }]))).unwrap();
    locked::enable(&mut v, &p, "motdepasse!", None, KdfParams { m_cost_kib: 64, t_cost: 1, p_cost: 1 }).unwrap();
    let count = |sql: &str| v.conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap();
    assert!(search::search(&v.conn, "chaudiere", 5).unwrap().is_empty());
    assert_eq!(count("SELECT COUNT(*) FROM file_text"), 0, "aucune copie en clair du texte");
    assert_eq!(count("SELECT COUNT(*) FROM ai_chats"), 0, "ni de la conversation");
    ai::chat_set(&v.conn, &p, Some(&json!([]))).unwrap();
    assert!(ai::chat_get(&v.conn, &p).unwrap().is_none(), "jamais gardée pour une page verrouillée");
}

#[test]
fn a_vault_of_carnet_1_5_keeps_everything_and_gains_file_names() {
    let (dir, mut v) = new_vault();
    let f = files::import_bytes(&v, "devis.docx", b"illisible").unwrap();
    let p = pages::create(&v.conn, None, "Travaux", "document").unwrap().id;
    let doc = json!({ "type": "doc", "content": [
        { "type": "paragraph", "content": [{ "type": "text", "text": "Refaire le toit" }] },
        { "type": "fileBlock", "attrs": { "fileId": f.id, "name": "devis.docx" } },
    ] });
    pages::save_content(&mut v.conn, &p, &doc).unwrap();
    // Retour au schéma 14 : l'index d'avant, sans la colonne des fichiers.
    v.conn
        .execute_batch(
            "CREATE TEMP TABLE o AS SELECT rowid AS rid, title, text, page_id, props FROM pages_fts;
             DROP TABLE pages_fts;
             CREATE VIRTUAL TABLE pages_fts USING fts5(title, text, page_id UNINDEXED, props, tokenize = 'unicode61 remove_diacritics 2');
             INSERT INTO pages_fts (rowid, title, text, page_id, props) SELECT rid, title, text, page_id, props FROM o;
             DROP TABLE o; DROP TABLE file_text; DROP TABLE ai_chats; DROP TABLE locked_values; PRAGMA user_version = 14;",
        )
        .unwrap();
    let root = v.root.clone();
    drop(v);
    let v = Vault::open(&root).unwrap();
    assert_eq!(db::schema_version(&v.conn).unwrap(), db::SCHEMA_VERSION);
    assert_eq!(pages::get_content(&v.conn, &p).unwrap().data, doc);
    for word in ["travaux", "toit", "devis"] {
        assert_eq!(search::search(&v.conn, word, 5).unwrap().len(), 1, "{word}");
    }
    drop(dir);
}

#[test]
fn a_database_goes_back_to_an_earlier_state_and_forth() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Budget").unwrap().page.id;
    let price = databases::add_property(&v.conn, &db, "Prix", "number", &json!({})).unwrap();
    let add = |v: &mut Vault, t: &str, n: i64| databases::add_row(&mut v.conn, &db, t, &values(&[(&price.id, json!(n))])).unwrap().page.id;
    let (rent, food) = (add(&mut v, "Loyer", 700), add(&mut v, "Courses", 300));
    versions::snapshot_database(&v.conn, &db, true).unwrap();
    let before = versions::list(&v.conn, &db).unwrap()[0].clone();
    let count = |v: &Vault| versions::list(&v.conn, &db).unwrap().len();
    let kept = count(&v);
    assert_eq!(before.words, 2, "le nombre de fiches");

    // Tout change : valeur, nom, fiche jetée, fiche ajoutée, colonne supprimée puis une autre créée.
    databases::set_value(&v.conn, &rent, &price.id, &json!(900)).unwrap();
    pages::rename(&v.conn, &rent, "Loyer 2027").unwrap();
    pages::trash(&v.conn, &food).unwrap();
    let extra = add(&mut v, "Voyage", 50);
    databases::delete_property(&v.conn, &price.id).unwrap();
    let note = databases::add_property(&v.conn, &db, "Note", "text", &json!({})).unwrap();
    databases::set_value(&v.conn, &extra, &note.id, &json!("été")).unwrap();
    assert_eq!(count(&v), kept, "une version par séance");

    let shape = |v: &Vault| {
        let d = databases::get(&v.conn, &db).unwrap();
        let mut rows: Vec<_> = d.rows.iter().map(|r| (r.page.title.clone(), r.values.values().map(|x| x.to_string()).collect::<Vec<_>>().join(","))).collect();
        rows.sort();
        (d.properties.iter().map(|p| p.name.clone()).collect::<Vec<_>>(), rows)
    };
    let pair = |a: &str, b: &str| (a.to_string(), b.to_string());
    let changed = shape(&v);
    assert_eq!(versions::restore(&mut v.conn, before.id).unwrap(), db);
    assert_eq!(shape(&v), (vec!["Statut".into(), "Date".into(), "Prix".into()], vec![pair("Courses", "300"), pair("Loyer", "700")]));
    assert!(pages::get(&v.conn, &extra).unwrap().trashed_at.is_some(), "à la corbeille, pas effacée");
    assert_eq!(search::search(&v.conn, "700", 5).unwrap().len(), 1);

    // La restauration se défait depuis l'historique.
    let undo = versions::list(&v.conn, &db).unwrap()[0].id;
    versions::restore(&mut v.conn, undo).unwrap();
    assert_eq!(shape(&v), changed);
}

#[test]
fn a_restored_row_survives_even_if_its_page_was_erased() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Contacts").unwrap().page.id;
    let gone = databases::add_row(&mut v.conn, &db, "Léa", &HashMap::new()).unwrap().page.id;
    versions::snapshot_database(&v.conn, &db, true).unwrap();
    let id = versions::list(&v.conn, &db).unwrap()[0].id;
    pages::trash(&v.conn, &gone).unwrap();
    pages::purge(&v.conn, &gone).unwrap();
    versions::restore(&mut v.conn, id).unwrap();
    assert_eq!(databases::rows(&v.conn, &db).unwrap()[0].page.title, "Léa");
}

#[test]
fn the_assistant_reads_the_agenda_only_when_allowed_and_never_the_notes() {
    let (_d, v) = new_vault();
    let task = |title: &str, due: Option<&str>, done| TaskInput { title: title.into(), notes: "code 4521".into(), done, priority: 3, due: due.map(Into::into), page_id: None, parent_id: None, rrule: None };
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    agenda::task_create(&v.conn, &task("Rendre le dossier", Some(&format!("{today}T14:00:00")), false)).unwrap();
    agenda::task_create(&v.conn, &task("Sans date", None, false)).unwrap();
    agenda::task_create(&v.conn, &task("Déjà faite", None, true)).unwrap();
    let ask = |scope, agenda| {
        let req = AiRequest { messages: vec![Turn { role: Role::User, text: "Ma semaine ?".into() }], scope, pages: vec![], blocks: None, selection: None, agenda };
        ai::build_prompt(&v.conn, &req).unwrap()
    };
    let p = ask(Scope::Vault, true);
    assert!(p.user.contains(&format!("- Rendre le dossier (échéance {today} 14:00, priorité haute)\n- Sans date (priorité haute)")), "{}", p.user);
    assert!(!p.user.contains("Déjà faite") && !p.user.contains("4521"));
    assert!(p.system.contains("<agenda>"));
    let p = ask(Scope::Vault, false);
    assert!(!p.user.contains("Rendre le dossier") && !p.system.contains("<agenda>"));
}

// ---------- Mot de passe commun ----------

const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };
const PASS: &str = "phrase commune";

fn with_common() -> (TempDir, Vault) {
    let (dir, mut v) = new_vault();
    task_notes::set_password(&mut v, None, PASS, Some("un indice"), FAST).unwrap();
    (dir, v)
}

/// Ni la base, ni son journal, ni le dossier des fichiers ne contiennent ce mot.
fn nowhere_in_clear(v: &Vault, word: &str) -> bool {
    fn files(dir: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
        for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            if e.path().is_dir() { files(&e.path(), out) } else { out.push(e.path()) }
        }
    }
    let mut all = vec![];
    files(&v.root, &mut all);
    !all.iter().filter_map(|p| std::fs::read(p).ok()).any(|b| b.windows(word.len()).any(|w| w == word.as_bytes()))
}

#[test]
fn one_password_opens_every_page_and_closing_it_closes_them_all() {
    let (_d, mut v) = with_common();
    let ids: Vec<String> = ["A", "B"].iter().map(|t| pages::create(&v.conn, None, t, "document").unwrap().id).collect();
    for id in &ids {
        pages::save_content(&mut v.conn, id, &text("mirabelle")).unwrap();
        let p = shared_lock::lock(&mut v, id).unwrap();
        assert!(p.is_locked && p.shared_lock);
    }
    assert!(nowhere_in_clear(&v, "mirabelle"));
    // Une seule clé à refermer.
    v.keys.remove(task_notes::KEY_ID);
    assert!(ids.iter().all(|id| locked::get_content(&mut v, id).is_err()));
    assert!(task_notes::unlock(&mut v, "autre phrase").is_err());
    task_notes::unlock(&mut v, PASS).unwrap();
    assert!(ids.iter().all(|id| locked::get_content(&mut v, id).unwrap().data == text("mirabelle")));
    // Changer le mot de passe ne touche à aucune page.
    task_notes::set_password(&mut v, Some(PASS), "nouvelle phrase", None, FAST).unwrap();
    v.keys.clear();
    task_notes::unlock(&mut v, "nouvelle phrase").unwrap();
    locked::save_content(&mut v, &ids[0], &text("quetsche")).unwrap();
    assert_eq!(locked::get_content(&mut v, &ids[0]).unwrap().data, text("quetsche"));
    // Le retirer remet tout en clair.
    task_notes::remove_password(&mut v, "nouvelle phrase").unwrap();
    assert!(!pages::get(&v.conn, &ids[1]).unwrap().is_locked);
    assert_eq!(pages::get_content(&v.conn, &ids[1]).unwrap().data, text("mirabelle"));
    assert!(!task_notes::status(&v.conn).unwrap().defined);
}

#[test]
fn a_page_with_its_own_password_keeps_it_until_asked_to_share() {
    let (_d, mut v) = with_common();
    let p = pages::create(&v.conn, None, "Ancienne", "document").unwrap().id;
    pages::save_content(&mut v.conn, &p, &text("secret")).unwrap();
    let meta = locked::enable(&mut v, &p, "son mot de passe", None, FAST).unwrap();
    assert!(meta.is_locked && !meta.shared_lock);
    v.keys.clear();
    // Le mot de passe commun ne l'ouvre pas.
    task_notes::unlock(&mut v, PASS).unwrap();
    assert!(locked::get_content(&mut v, &p).is_err());
    assert!(shared_lock::lock(&mut v, &p).is_err(), "il faut d'abord l'ouvrir");
    locked::unlock(&mut v, &p, "son mot de passe").unwrap();
    assert!(shared_lock::lock(&mut v, &p).unwrap().shared_lock);
    v.keys.clear();
    task_notes::unlock(&mut v, PASS).unwrap();
    assert_eq!(locked::get_content(&mut v, &p).unwrap().data, text("secret"));
}

#[test]
fn a_locked_folder_protects_what_it_holds_and_what_comes_later() {
    let (_d, mut v) = with_common();
    let folder = pages::create(&v.conn, None, "Santé", "folder").unwrap().id;
    let sub = pages::create(&v.conn, Some(&folder), "Analyses", "folder").unwrap().id;
    let page = pages::create(&v.conn, Some(&sub), "Bilan", "document").unwrap().id;
    let img = files::import_bytes(&v, "radio.png", b"pixels-de-radio").unwrap();
    let doc = json!({ "type": "doc", "content": [{ "type": "image", "attrs": { "fileId": img.id } }, { "type": "paragraph", "content": [{ "type": "text", "text": "cholestérol" }] }] });
    pages::save_content(&mut v.conn, &page, &doc).unwrap();
    let outside = pages::create(&v.conn, None, "Dehors", "document").unwrap().id;
    pages::save_content(&mut v.conn, &outside, &text("groseille")).unwrap();

    shared_lock::lock(&mut v, &folder).unwrap();
    for id in [&folder, &sub, &page] {
        assert!(pages::get(&v.conn, id).unwrap().shared_lock);
    }
    assert!(!pages::get(&v.conn, &outside).unwrap().is_locked);
    assert!(nowhere_in_clear(&v, "cholest") && nowhere_in_clear(&v, "pixels-de-radio"));
    assert!(search::search(&v.conn, "cholesterol", 5).unwrap().is_empty());

    // Fermé : on n'y ajoute rien, on n'y dépose rien.
    v.keys.clear();
    assert!(shared_lock::check_parent(&mut v, Some(&sub)).is_err());
    assert!(shared_lock::check_move(&mut v, &outside, Some(&sub)).is_err());
    assert!(shared_lock::check_parent(&mut v, None).is_ok());
    // Arrivée quand même (sauvegarde remise, par exemple) : chiffrée à la prochaine ouverture.
    pages::move_page(&v.conn, &outside, Some(&sub), 0).unwrap();
    shared_lock::settle(&mut v).unwrap();
    assert!(!pages::get(&v.conn, &outside).unwrap().is_locked);
    task_notes::unlock(&mut v, PASS).unwrap();
    assert!(pages::get(&v.conn, &outside).unwrap().shared_lock);
    assert!(nowhere_in_clear(&v, "groseille"));

    // Une page du dossier ne se déverrouille pas seule ; le dossier rend tout, images comprises.
    assert!(shared_lock::unlock_for_good(&mut v, &page, PASS).is_err());
    assert!(shared_lock::unlock_for_good(&mut v, &folder, "mauvaise phrase").is_err());
    shared_lock::unlock_for_good(&mut v, &folder, PASS).unwrap();
    assert_eq!(pages::get_content(&v.conn, &outside).unwrap().data, text("groseille"));
    let back = pages::get_content(&v.conn, &page).unwrap().data;
    let id = back["content"][0]["attrs"]["fileId"].as_str().unwrap();
    let info = files::get(&v.conn, id).unwrap().unwrap();
    assert_eq!(std::fs::read(files::file_path(&v.files_dir(), &info)).unwrap(), b"pixels-de-radio");
    assert_eq!(search::search(&v.conn, "cholesterol", 5).unwrap().len(), 1);
}

#[test]
fn a_locked_database_hides_its_columns_everywhere_and_still_works() {
    let (_d, mut v) = with_common();
    let base = databases::create(&mut v.conn, None, "Comptes").unwrap();
    let id = base.page.id.clone();
    let date = base.properties[1].id.clone();
    let code = databases::add_property(&v.conn, &id, "Code", "text", &json!({})).unwrap();
    let scan = databases::add_property(&v.conn, &id, "Scan", "file", &json!({})).unwrap();
    let f = files::import_bytes(&v, "carte.png", b"image-de-carte").unwrap();
    let row = databases::add_row(&mut v.conn, &id, "Banque", &values(&[
        (&code.id, json!("tamarin")), (&date, json!("2026-12-30")), (&scan.id, json!([{ "fileId": f.id, "name": "carte.png" }])),
    ])).unwrap().page.id;
    pages::save_content(&mut v.conn, &row, &text("rhubarbe")).unwrap();
    versions::snapshot_database(&v.conn, &id, true).unwrap();
    let before = shared_lock::database(&mut v, &id).unwrap().rows[0].values.clone();
    assert_eq!(databases::dates(&v.conn, "2026-01-01", "2027-12-31").unwrap().len(), 1);
    assert_eq!(search::search(&v.conn, "tamarin", 5).unwrap().len(), 1);

    shared_lock::lock(&mut v, &id).unwrap();
    for word in ["tamarin", "rhubarbe", "image-de-carte"] {
        assert!(nowhere_in_clear(&v, word), "{word} en clair");
    }
    assert!(databases::dates(&v.conn, "2026-01-01", "2027-12-31").unwrap().is_empty());
    assert!(databases::date_columns(&v.conn).unwrap().is_empty());
    assert!(search::search(&v.conn, "tamarin", 5).unwrap().is_empty());
    assert!(versions::list(&v.conn, &id).unwrap().is_empty());

    // Ouverte, elle se lit et se modifie comme avant.
    let db = shared_lock::database(&mut v, &id).unwrap();
    assert_eq!(db.rows[0].values[&code.id], json!("tamarin"));
    let enc = db.rows[0].values[&scan.id][0]["fileId"].as_str().unwrap().to_string();
    assert_eq!(locked::read_file(&mut v, &enc).unwrap().bytes, b"image-de-carte");
    shared_lock::set_value(&mut v, &row, &code.id, &json!("goyave")).unwrap();
    let new = shared_lock::add_row(&mut v, &id, "Assurance", &values(&[(&code.id, json!("papaye"))])).unwrap();
    assert!(new.page.shared_lock);
    assert!(nowhere_in_clear(&v, "goyave") && nowhere_in_clear(&v, "papaye"));
    // Écrire dans la fiche garde le fichier de sa colonne au vidage de la corbeille.
    locked::save_content(&mut v, &row, &text("rhubarbe")).unwrap();
    trash::empty(&mut v).unwrap();
    assert!(locked::read_file(&mut v, &enc).is_ok());

    // Colonne supprimée puis remise, comme le fait Annuler.
    let col = databases::properties(&v.conn, &id).unwrap().into_iter().find(|p| p.id == code.id).unwrap();
    shared_lock::delete_property(&mut v, &code.id).unwrap();
    assert!(!shared_lock::database(&mut v, &id).unwrap().rows.iter().any(|r| r.values.contains_key(&code.id)));
    shared_lock::restore_property(&mut v, &col, &values(&[(&row, json!("goyave")), (&new.page.id, json!("papaye"))])).unwrap();
    assert_eq!(shared_lock::row_of(&mut v, &row).unwrap().unwrap().1.values[&code.id], json!("goyave"));

    // Fermée : rien ne se lit ni ne s'écrit.
    v.keys.clear();
    assert!(shared_lock::database(&mut v, &id).is_err());
    assert!(shared_lock::set_value(&mut v, &row, &code.id, &json!("x")).is_err());
    assert!(shared_lock::delete_property(&mut v, &code.id).is_err());
    assert!(shared_lock::add_row(&mut v, &id, "Non", &values(&[])).is_err());

    // Déverrouillée pour de bon : tout revient, fichier compris.
    shared_lock::unlock_for_good(&mut v, &id, PASS).unwrap();
    let db = databases::get(&v.conn, &id).unwrap();
    let got = &db.rows.iter().find(|r| r.page.id == row).unwrap().values;
    assert_eq!(got[&code.id], json!("goyave"));
    assert_eq!(got[&date], before[&date]);
    let back = files::get(&v.conn, got[&scan.id][0]["fileId"].as_str().unwrap()).unwrap().unwrap();
    assert_eq!(std::fs::read(files::file_path(&v.files_dir(), &back)).unwrap(), b"image-de-carte");
    assert_eq!(databases::dates(&v.conn, "2026-01-01", "2027-12-31").unwrap().len(), 1);
    assert_eq!(search::search(&v.conn, "papaye", 5).unwrap().len(), 1);
}

#[test]
fn rows_with_their_own_password_are_never_left_half_protected() {
    let (_d, mut v) = with_common();
    let id = databases::create(&mut v.conn, None, "Base").unwrap().page.id;
    let col = databases::add_property(&v.conn, &id, "Note", "text", &json!({})).unwrap().id;
    let a = databases::add_row(&mut v.conn, &id, "A", &values(&[(&col, json!("kumquat"))])).unwrap().page.id;
    let b = databases::add_row(&mut v.conn, &id, "B", &values(&[(&col, json!("litchi"))])).unwrap().page.id;
    locked::enable(&mut v, &a, "son mot de passe", None, FAST).unwrap();
    assert!(shared_lock::lock(&mut v, &id).unwrap_err().to_string().contains("propre mot de passe"));
    assert!(!pages::get(&v.conn, &id).unwrap().is_locked, "rien n'a changé");
    assert!(!pages::get(&v.conn, &b).unwrap().is_locked);
    // Passée au mot de passe commun, la base entière se verrouille : ses colonnes aussi.
    shared_lock::lock(&mut v, &a).unwrap();
    shared_lock::lock(&mut v, &id).unwrap();
    assert!(nowhere_in_clear(&v, "kumquat") && nowhere_in_clear(&v, "litchi"));
    let db = shared_lock::database(&mut v, &id).unwrap();
    assert_eq!(db.rows.iter().map(|r| r.values[&col].clone()).collect::<Vec<_>>(), [json!("kumquat"), json!("litchi")]);
}
