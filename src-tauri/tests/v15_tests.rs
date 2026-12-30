//! Tests V15 : dossiers de code (contenu, aperçu isolé, export), vue Diagramme, notes de tâche verrouillées.

use carnet_lib::agenda::{self, DeletedTask, Task, TaskInput};
use carnet_lib::ai::{self, AiRequest, Role, Scope, Turn};
use carnet_lib::crypto::KdfParams;
use carnet_lib::{code, copy, databases, locked, pages, search, task_notes, vault::Vault, versions};
use serde_json::json;
use tempfile::TempDir;

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V15").unwrap();
    (dir, v)
}

fn site() -> serde_json::Value {
    json!({ "files": [
        { "path": "index.html", "content": "<!DOCTYPE html>\n<script src=\"js/app.js\"></script>\n<p>Tournesol</p>" },
        { "path": "js/app.js", "content": "const a = 1;\nconsole.log(a);\n" },
        { "path": "img/point.png", "content": "iVBORw==", "base64": true },
    ] })
}

#[test]
fn a_code_folder_is_stored_searched_versioned_and_copied() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Site", "code").unwrap();
    let c = pages::get_content(&v.conn, &p.id).unwrap();
    assert_eq!(c.format, "code-json");
    assert!(code::serve(&c.data, &p.id, "").is_some(), "le dossier de départ s'affiche");
    assert!(pages::validate(&c.format, &c.data).is_ok());
    pages::save_content(&mut v.conn, &p.id, &c.data).unwrap();
    pages::save_content(&mut v.conn, &p.id, &site()).unwrap();
    assert_eq!(search::search(&v.conn, "tournesol", 10).unwrap()[0].page_id, p.id);
    assert_eq!(versions::list(&v.conn, &p.id).unwrap().len(), 1);
    let twin = copy::duplicate(&mut v.conn, &p.id).unwrap();
    assert_eq!(pages::get_content(&v.conn, &twin.id).unwrap().data, site());
}

#[test]
fn bad_paths_are_refused() {
    let file = |path: &str| json!({ "files": [{ "path": path, "content": "" }] });
    for ok in ["a.html", "css/été 2.css", ".env", "a/b/c"] {
        assert!(code::is_valid(&file(ok)), "{ok}");
    }
    for bad in ["", "/a", "a/", "a//b", "../a", "a/../b", "a\\b", "C:a", "a?", "a.", " a"] {
        assert!(!code::is_valid(&file(bad)), "{bad}");
    }
    assert!(!code::is_valid(&json!({ "files": [{ "path": "a", "content": "" }, { "path": "A", "content": "" }] })));
    assert!(!code::is_valid(&json!({ "files": [{ "path": "a" }] })));
    assert!(!code::is_valid(&json!({})));
    assert!(code::is_valid(&json!({ "files": [] })));
    assert!(code::is_valid(&json!({ "files": [], "folders": ["img/icônes"] })));
    assert!(!code::is_valid(&json!({ "files": [], "folders": ["../img"] })));
    assert!(!code::is_valid(&json!({ "files": [], "folders": "img" })));
}

#[test]
fn the_preview_is_isolated() {
    let doc = site();
    let page = code::serve(&doc, "abc", "index.html").unwrap();
    let html = String::from_utf8(page.body).unwrap();
    assert!(page.mime.starts_with("text/html"));
    // Après le doctype, sans ajouter de ligne : les numéros des erreurs restent justes.
    assert!(html.starts_with("<!DOCTYPE html><script>"));
    assert_eq!(html.lines().count(), 3);
    assert!(html.contains("<script crossorigin src=\"js/app.js\">"));
    // Ni l'origine de Carnet, ni les fichiers du coffre, ni internet.
    assert!(page.csp.starts_with("sandbox allow-scripts") && !page.csp.contains("allow-same-origin"));
    assert!(page.csp.contains("default-src 'none'") && page.csp.contains("http://carnet.localhost/code/abc/"));
    assert!(!page.csp.contains("https:") && !page.csp.contains('*'));

    assert!(code::serve(&doc, "abc", "js/app.js").unwrap().mime.starts_with("text/javascript"));
    assert_eq!(code::serve(&doc, "abc", "img/point.png").unwrap().body, [0x89, b'P', b'N', b'G']);
    assert!(code::serve(&doc, "abc", "js/").is_none());
    assert!(code::serve(&doc, "abc", "../vault.db").is_none());
    // Sans doctype, page vide, caractères accentués en tête : rien ne casse.
    for content in ["", "<p>", "éàéàéàéàé", "\n <!doctype"] {
        assert!(code::serve(&json!({ "files": [{ "path": "index.html", "content": content }] }), "abc", "").is_some(), "{content}");
    }
}

#[test]
fn a_locked_code_folder_leaves_no_clear_text() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Secret", "code").unwrap();
    pages::save_content(&mut v.conn, &p.id, &site()).unwrap();
    locked::enable(&mut v, &p.id, "cheval pile agrafe", None, KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 }).unwrap();
    assert!(search::search(&v.conn, "tournesol", 10).unwrap().is_empty());
    assert_eq!(locked::get_content(&mut v, &p.id).unwrap().data, site());
}

#[test]
fn export_never_touches_an_existing_folder() {
    let out = TempDir::new().unwrap();
    let first = code::export(&site(), out.path(), "Mon site", false).unwrap();
    assert_eq!(first.files, 3);
    assert_eq!(std::fs::read(out.path().join("Mon site/img/point.png")).unwrap(), [0x89, b'P', b'N', b'G']);
    std::fs::write(out.path().join("Mon site/index.html"), "à moi").unwrap();
    let second = code::export(&site(), out.path(), "Mon site", false).unwrap();
    assert!(second.folder.ends_with("Mon site (2)"));
    assert_eq!(std::fs::read_to_string(out.path().join("Mon site/index.html")).unwrap(), "à moi");
    code::export(&site(), out.path(), "Mon site", true).unwrap();
    assert!(std::fs::read_to_string(out.path().join("Mon site/index.html")).unwrap().contains("Tournesol"));
    assert!(code::export(&site(), out.path(), "../ailleurs", false).is_err());
}

#[test]
fn empty_folders_are_listed_exported_and_opened_in_the_browser_copy() {
    let mut doc = site();
    doc["folders"] = json!(["polices"]);
    let p = code::paths(&doc);
    assert_eq!((p.files.len(), p.folders.as_slice()), (3, ["polices".to_string()].as_slice()));
    let out = TempDir::new().unwrap();
    code::export(&doc, out.path(), "Site", false).unwrap();
    assert!(out.path().join("Site/polices").is_dir());

    let id = "00000000-0000-7000-8000-00000000c0de";
    let page = code::export_for_browser(&doc, id, "index.html").unwrap();
    // Sans le script de l'aperçu : la page est celle de l'utilisateur, telle quelle.
    assert!(std::fs::read_to_string(&page).unwrap().starts_with("<!DOCTYPE html>\n<script src"));
    std::fs::write(page.parent().unwrap().join("vieux.txt"), "x").unwrap();
    let page = code::export_for_browser(&doc, id, "index.html").unwrap();
    assert!(!page.parent().unwrap().join("vieux.txt").exists(), "la copie est refaite à neuf");
    assert!(code::export_for_browser(&doc, "../ailleurs", "index.html").is_err());
    assert!(code::export_for_browser(&doc, id, "absent.html").is_err());
    std::fs::remove_dir_all(page.parent().unwrap()).unwrap();
}

#[test]
fn the_assistant_sees_numbered_lines() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Site", "code").unwrap();
    pages::save_content(&mut v.conn, &p.id, &site()).unwrap();
    let ask = |scope, pages| AiRequest { messages: vec![Turn { role: Role::User, text: "Ajoute un titre".into() }], scope, pages, blocks: None, selection: None, agenda: false };
    let prompt = ai::build_prompt(&v.conn, &ask(Scope::Page, vec![p.id.clone()])).unwrap();
    assert!(prompt.user.contains("type=\"code\""));
    assert!(prompt.user.contains("=== js/app.js (2 lignes)\n1| const a = 1;\n2| console.log(a);"));
    assert!(prompt.user.contains("=== img/point.png (fichier binaire, non transmis)") && !prompt.user.contains("iVBORw"));
    assert!(prompt.system.contains("op=\"lines\"") && !prompt.system.contains("op=\"add-row\""));
    assert!(ai::build_prompt(&v.conn, &ask(Scope::New, vec![])).unwrap().system.contains("kind=\"code\""));
}

#[test]
fn views_can_be_reordered() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Budget").unwrap();
    let chart = databases::add_view(&v.conn, &db.page.id, "Diagramme", "chart", &json!({})).unwrap();
    databases::move_view(&v.conn, &chart.id, db.views[0].position - 1.0).unwrap();
    assert_eq!(databases::get(&v.conn, &db.page.id).unwrap().views[0].id, chart.id);
}

#[test]
fn a_chart_view_keeps_its_columns_when_the_database_is_copied() {
    let (_d, mut v) = new_vault();
    let db = databases::create(&mut v.conn, None, "Budget").unwrap();
    let price = databases::add_property(&v.conn, &db.page.id, "Prix", "number", &json!({})).unwrap();
    let status = db.properties[0].id.clone();
    databases::add_view(&v.conn, &db.page.id, "Camembert", "chart", &json!({ "chart": "pie", "groupBy": status, "measure": price.id })).unwrap();
    let twin = copy::duplicate(&mut v.conn, &db.page.id).unwrap();
    let copied = databases::get(&v.conn, &twin.id).unwrap();
    let view = copied.views.iter().find(|x| x.kind == "chart").unwrap();
    let id = |name: &str| json!(copied.properties.iter().find(|p| p.name == name).unwrap().id);
    assert_eq!(view.config["measure"], id("Prix"));
    assert_eq!(view.config["groupBy"], id(&db.properties[0].name));
}

// ---------- Notes de tâche verrouillées ----------

const PW: &str = "cheval pile agrafe";
const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };

fn task(v: &Vault, title: &str, notes: &str) -> Task {
    agenda::task_create(&v.conn, &serde_json::from_value(json!({ "title": title, "notes": notes })).unwrap()).unwrap()
}

/// Le texte est-il lisible quelque part dans les fichiers du coffre ?
fn on_disk(v: &Vault, needle: &str) -> bool {
    ["vault.db", "vault.db-wal"].iter().filter_map(|f| std::fs::read(v.root.join(f)).ok()).any(|b| b.windows(needle.len()).any(|w| w == needle.as_bytes()))
}

#[test]
fn locked_notes_are_encrypted_and_open_with_the_password_from_settings() {
    let (_d, mut v) = new_vault();
    let t = task(&v, "Banque", "code du coffre 4815162342");
    // Rien à verrouiller sans mot de passe défini.
    assert!(task_notes::set_locked(&mut v, &t.id, true).is_err());
    assert!(!task_notes::status(&v.conn).unwrap().defined);
    assert!(task_notes::set_password(&mut v, None, "court", None, FAST).is_err());
    task_notes::set_password(&mut v, None, PW, Some("agrafeuse"), FAST).unwrap();

    let locked = task_notes::set_locked(&mut v, &t.id, true).unwrap();
    assert!(locked.notes_locked && locked.notes.is_empty());
    assert!(!on_disk(&v, "4815162342"), "les notes ne restent pas en clair sur le disque");
    assert_eq!(task_notes::read(&mut v, &t.id).unwrap(), "code du coffre 4815162342");
    task_notes::write(&mut v, &t.id, "nouveau code").unwrap();

    // Reverrouillé (comme une page) : plus rien ne se lit ni ne s'écrit.
    v.keys.clear();
    assert!(task_notes::read(&mut v, &t.id).is_err());
    assert!(task_notes::write(&mut v, &t.id, "x").is_err());
    assert!(task_notes::unlock(&mut v, "mauvais mot de passe").is_err());
    let s = task_notes::status(&v.conn).unwrap();
    assert_eq!((s.defined, s.hint.as_deref(), s.locked), (true, Some("agrafeuse"), 1));
    task_notes::unlock(&mut v, PW).unwrap();
    assert_eq!(task_notes::read(&mut v, &t.id).unwrap(), "nouveau code");
}

#[test]
fn editing_a_task_never_touches_its_locked_notes() {
    let (_d, mut v) = new_vault();
    task_notes::set_password(&mut v, None, PW, None, FAST).unwrap();
    let t = task(&v, "Banque", "secret");
    task_notes::set_locked(&mut v, &t.id, true).unwrap();
    v.keys.clear();
    let input: TaskInput = serde_json::from_value(json!({ "title": "Banque !", "notes": "écrasé", "done": true })).unwrap();
    let after = agenda::task_update(&v.conn, &t.id, &input).unwrap();
    assert_eq!((after.title.as_str(), after.notes.as_str(), after.done, after.notes_locked), ("Banque !", "", true, true));
    // Supprimer puis annuler : la même tâche, et ses notes s'ouvrent toujours.
    let gone = agenda::task_delete(&v.conn, &t.id).unwrap();
    let sent: Vec<DeletedTask> = serde_json::from_str(&serde_json::to_string(&gone).unwrap()).unwrap();
    agenda::task_restore(&mut v.conn, &sent).unwrap();
    task_notes::unlock(&mut v, PW).unwrap();
    assert_eq!(task_notes::read(&mut v, &t.id).unwrap(), "secret");
}

#[test]
fn a_deleted_task_comes_back_with_its_subtasks() {
    let (_d, mut v) = new_vault();
    let t = task(&v, "Valise", "bleue");
    agenda::task_create(&v.conn, &serde_json::from_value(json!({ "title": "Chargeur", "parentId": t.id })).unwrap()).unwrap();
    let gone = agenda::task_delete(&v.conn, &t.id).unwrap();
    assert_eq!(gone.iter().map(|g| g.task.title.as_str()).collect::<Vec<_>>(), ["Valise", "Chargeur"]);
    assert!(agenda::task_list(&v.conn).unwrap().is_empty());
    agenda::task_restore(&mut v.conn, &gone).unwrap();
    let back = agenda::task_list(&v.conn).unwrap();
    assert_eq!(back.len(), 2);
    assert_eq!(agenda::task_get(&v.conn, &t.id).unwrap().notes, "bleue");
    assert_eq!(back.iter().find(|x| x.title == "Chargeur").unwrap().parent_id.as_deref(), Some(t.id.as_str()));
}

#[test]
fn the_notes_password_can_be_changed_or_removed() {
    let (_d, mut v) = new_vault();
    task_notes::set_password(&mut v, None, PW, None, FAST).unwrap();
    let t = task(&v, "Banque", "secret");
    task_notes::set_locked(&mut v, &t.id, true).unwrap();
    v.keys.clear();
    // Sans l'ancien mot de passe, impossible d'en mettre un autre.
    assert!(task_notes::set_password(&mut v, None, "un autre mot de passe", None, FAST).is_err());
    assert!(task_notes::set_password(&mut v, Some("faux mot de passe"), "un autre mot de passe", None, FAST).is_err());
    task_notes::set_password(&mut v, Some(PW), "un autre mot de passe", None, FAST).unwrap();
    v.keys.clear();
    assert!(task_notes::unlock(&mut v, PW).is_err());
    assert!(task_notes::remove_password(&mut v, PW).is_err());
    task_notes::remove_password(&mut v, "un autre mot de passe").unwrap();
    let t = agenda::task_get(&v.conn, &t.id).unwrap();
    assert_eq!((t.notes.as_str(), t.notes_locked), ("secret", false));
    assert!(!task_notes::status(&v.conn).unwrap().defined);
}
