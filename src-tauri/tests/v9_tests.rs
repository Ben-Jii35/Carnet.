//! Tests V9 : historique des versions et duplication de pages.

use carnet_lib::copy;
use carnet_lib::crypto::KdfParams;
use carnet_lib::{db, locked, pages, trash, vault::Vault, versions};
use serde_json::json;
use tempfile::TempDir;

const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V9").unwrap();
    (dir, v)
}

fn doc(text: &str) -> serde_json::Value {
    json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": text }] }] })
}

/// Vieillit les versions pour simuler une nouvelle séance d'écriture.
fn age(v: &Vault) {
    v.conn.execute("UPDATE page_versions SET created_at = created_at - ?1", [versions::SESSION_GAP_MS + 1]).unwrap();
}

#[test]
fn v8_vault_migrates() {
    let (_dir, v) = new_vault();
    v.conn.execute_batch("ALTER TABLE events DROP COLUMN reminder; ALTER TABLE tasks DROP COLUMN notes_secret; DROP INDEX idx_tasks_parent; ALTER TABLE tasks DROP COLUMN parent_id; ALTER TABLE tasks DROP COLUMN rrule; DROP TABLE page_versions; ALTER TABLE categories DROP COLUMN icon; DROP TABLE file_text; DROP TABLE ai_chats; DROP TABLE locked_values; PRAGMA user_version = 6;").unwrap();
    let root = v.root.clone();
    drop(v);
    let v = Vault::open(&root).unwrap();
    assert_eq!(db::schema_version(&v.conn).unwrap(), db::SCHEMA_VERSION);
}

#[test]
fn one_version_per_session_and_restore_is_reversible() {
    let (_dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Notes", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("premier jet")).unwrap();
    // Le premier contenu non vide n'a pas d'antécédent à garder… sauf la page vide, ignorée.
    assert!(versions::list(&v.conn, &p.id).unwrap().is_empty());

    pages::save_content(&mut v.conn, &p.id, &doc("deuxième version")).unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("deuxième version, suite")).unwrap();
    let list = versions::list(&v.conn, &p.id).unwrap();
    assert_eq!(list.len(), 1, "une seule version pour la séance");
    assert_eq!(list[0].words, 2);

    age(&v);
    pages::save_content(&mut v.conn, &p.id, &doc("troisième")).unwrap();
    assert_eq!(versions::list(&v.conn, &p.id).unwrap().len(), 2);

    // Restaurer la plus ancienne : l'état courant est gardé avant.
    let oldest = versions::list(&v.conn, &p.id).unwrap().last().unwrap().id;
    let pid = versions::restore(&mut v.conn, oldest).unwrap();
    assert_eq!(pid, p.id);
    assert_eq!(pages::get_content(&v.conn, &p.id).unwrap().data, doc("premier jet"));
    let list = versions::list(&v.conn, &p.id).unwrap();
    assert_eq!(list.len(), 3);
    assert_eq!(versions::get(&v.conn, list[0].id).unwrap().data, doc("troisième"));
}

#[test]
fn same_content_is_not_versioned_and_history_is_capped() {
    let (_dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Notes", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("a")).unwrap();
    age(&v);
    pages::save_content(&mut v.conn, &p.id, &doc("a")).unwrap();
    assert!(versions::list(&v.conn, &p.id).unwrap().is_empty());
    for i in 0..(versions::KEEP + 5) {
        age(&v);
        pages::save_content(&mut v.conn, &p.id, &doc(&format!("v{i}"))).unwrap();
    }
    assert_eq!(versions::list(&v.conn, &p.id).unwrap().len() as i64, versions::KEEP);
}

#[test]
fn locking_purges_history() {
    let (_dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Secret", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("version en clair")).unwrap();
    age(&v);
    pages::save_content(&mut v.conn, &p.id, &doc("autre")).unwrap();
    age(&v);
    pages::save_content(&mut v.conn, &p.id, &doc("encore")).unwrap();
    assert!(!versions::list(&v.conn, &p.id).unwrap().is_empty());
    locked::enable(&mut v, &p.id, "mot de passe solide", None, FAST).unwrap();
    assert!(versions::list(&v.conn, &p.id).unwrap().is_empty());
    let n: i64 = v.conn.query_row("SELECT COUNT(*) FROM page_versions", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 0);
}

#[test]
fn duplicate_copies_content_next_to_original() {
    let (_dir, mut v) = new_vault();
    let a = pages::create(&v.conn, None, "A", "document").unwrap();
    let b = pages::create(&v.conn, None, "B", "document").unwrap();
    pages::save_content(&mut v.conn, &a.id, &doc("contenu")).unwrap();
    pages::set_icon(&v.conn, &a.id, Some("📘")).unwrap();
    let c = copy::duplicate(&mut v.conn, &a.id).unwrap();
    assert_eq!(c.title, "A (copie)");
    assert_eq!(c.icon.as_deref(), Some("📘"));
    assert_eq!(pages::get_content(&v.conn, &c.id).unwrap().data, doc("contenu"));
    let mut roots: Vec<_> = pages::list(&v.conn).unwrap().into_iter().filter(|p| p.parent_id.is_none()).collect();
    roots.sort_by(|x, y| x.position.partial_cmp(&y.position).unwrap());
    let order: Vec<_> = roots.iter().map(|p| p.title.as_str()).collect();
    assert_eq!(order, ["A", "A (copie)", "B"]);
    let _ = b;
    let folder = pages::create(&v.conn, None, "Dossier", "folder").unwrap();
    assert!(copy::duplicate(&mut v.conn, &folder.id).is_err());
}

#[test]
fn export_and_import_markdown_tree() {
    use carnet_lib::markdown::{self, ExportEntry};
    let (_dir, v) = new_vault();
    let out = TempDir::new().unwrap();
    let entries = vec![
        ExportEntry { path: "Accueil.md".into(), content: "# Accueil\n\nBonjour".into() },
        ExportEntry { path: "Projets/Site.md".into(), content: "Le site".into() },
    ];
    assert_eq!(markdown::export_many(&v, out.path(), &entries).unwrap(), 2);
    assert!(out.path().join("Projets/Site.md").is_file());
    assert!(markdown::export_many(&v, out.path(), &[ExportEntry { path: "../evil.md".into(), content: String::new() }]).is_err());
    assert_eq!(markdown::safe_relative("a/./b:c.md").unwrap(), std::path::PathBuf::from("a/b_c.md"));

    std::fs::create_dir_all(out.path().join(".obsidian")).unwrap();
    std::fs::write(out.path().join(".obsidian/x.md"), "caché").unwrap();
    std::fs::create_dir_all(out.path().join("Notes 0123456789abcdef0123456789abcdef")).unwrap();
    std::fs::write(out.path().join("Notes 0123456789abcdef0123456789abcdef/Idée 0123456789abcdef0123456789abcdef.md"), "texte").unwrap();
    let files = markdown::import_dir(&v, out.path()).unwrap().files;
    let names: Vec<_> = files.iter().map(|f| (f.folders.join("/"), f.title.clone())).collect();
    assert_eq!(
        names,
        [("".to_string(), "Accueil".to_string()), ("Notes".to_string(), "Idée".to_string()), ("Projets".to_string(), "Site".to_string())]
    );
    assert_eq!(files[0].markdown.trim(), "Bonjour");
}

fn task(title: &str, due: Option<&str>) -> carnet_lib::agenda::TaskInput {
    carnet_lib::agenda::TaskInput {
        title: title.into(),
        notes: String::new(),
        done: false,
        priority: 0,
        due: due.map(String::from),
        page_id: None,
        parent_id: None,
        rrule: None,
    }
}

#[test]
fn subtasks_one_level_and_cascade() {
    use carnet_lib::agenda;
    let (_dir, v) = new_vault();
    let p = agenda::task_create(&v.conn, &task("Déménager", None)).unwrap();
    let c = agenda::task_create(&v.conn, &agenda::TaskInput { parent_id: Some(p.id.clone()), ..task("Cartons", None) }).unwrap();
    assert_eq!(c.parent_id.as_deref(), Some(p.id.as_str()));
    // Pas de petit-enfant, pas de parent devenu enfant.
    assert!(agenda::task_create(&v.conn, &agenda::TaskInput { parent_id: Some(c.id.clone()), ..task("x", None) }).is_err());
    let other = agenda::task_create(&v.conn, &task("Autre", None)).unwrap();
    assert!(agenda::task_update(&v.conn, &p.id, &agenda::TaskInput { parent_id: Some(other.id.clone()), ..task("Déménager", None) }).is_err());
    agenda::task_delete(&v.conn, &p.id).unwrap();
    assert!(agenda::task_get(&v.conn, &c.id).is_err());
}

#[test]
fn repeating_task_moves_to_next_due() {
    use carnet_lib::agenda;
    use chrono::NaiveDate;
    let d = |s: &str| NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap();
    assert_eq!(agenda::next_due("2026-12-21", "FREQ=WEEKLY", d("2026-12-19")).as_deref(), Some("2026-12-28"));
    // En retard de plusieurs semaines : on saute à la première échéance à venir.
    assert_eq!(agenda::next_due("2026-11-02", "FREQ=WEEKLY", d("2026-12-19")).as_deref(), Some("2026-12-21"));
    assert_eq!(agenda::next_due("2026-12-19T09:00:00", "FREQ=DAILY", d("2026-12-19")).as_deref(), Some("2026-12-20T09:00:00"));
    assert_eq!(agenda::next_due("2026-01-31", "FREQ=MONTHLY", d("2026-01-31")).as_deref(), Some("2026-03-31"));

    let (_dir, v) = new_vault();
    let far = "2099-01-05";
    let t = agenda::task_create(&v.conn, &agenda::TaskInput { rrule: Some("FREQ=WEEKLY".into()), ..task("Poubelles", Some(far)) }).unwrap();
    let sub = agenda::task_create(&v.conn, &agenda::TaskInput { parent_id: Some(t.id.clone()), done: true, ..task("Sortir le bac", None) }).unwrap();
    let after = agenda::task_update(&v.conn, &t.id, &agenda::TaskInput { done: true, rrule: Some("FREQ=WEEKLY".into()), ..task("Poubelles", Some(far)) }).unwrap();
    assert!(!after.done);
    assert_eq!(after.due.as_deref(), Some("2099-01-12"));
    assert!(!agenda::task_get(&v.conn, &sub.id).unwrap().done);
    assert!(agenda::task_create(&v.conn, &agenda::TaskInput { rrule: Some("FREQ=WEEKLY".into()), ..task("Sans date", None) }).is_err());
    assert!(agenda::task_create(&v.conn, &agenda::TaskInput { rrule: Some("n'importe quoi".into()), ..task("x", Some(far)) }).is_err());
}

#[test]
fn all_links_for_graph_skip_trash() {
    let (_dir, mut v) = new_vault();
    let a = pages::create(&v.conn, None, "A", "document").unwrap();
    let b = pages::create(&v.conn, None, "B", "document").unwrap();
    let c = pages::create(&v.conn, None, "C", "document").unwrap();
    let link = |id: &str| json!({"type":"pageLink","attrs":{"pageId": id, "label":"x"}});
    let d = json!({"type":"doc","content":[{"type":"paragraph","content":[link(&b.id), link(&c.id), link(&b.id)]}]});
    pages::save_content(&mut v.conn, &a.id, &d).unwrap();
    assert_eq!(pages::all_links(&v.conn).unwrap().len(), 2);
    pages::trash(&v.conn, &c.id).unwrap();
    assert_eq!(pages::all_links(&v.conn).unwrap(), vec![(a.id.clone(), b.id.clone())]);
}

#[test]
fn unlinked_mentions_and_link_first_mention() {
    use carnet_lib::search;
    let (_dir, mut v) = new_vault();
    let target = pages::create(&v.conn, None, "Projet Atlas", "document").unwrap();
    let a = pages::create(&v.conn, None, "Notes", "document").unwrap();
    let b = pages::create(&v.conn, None, "Autre", "document").unwrap();
    let d = json!({"type":"doc","content":[
        {"type":"paragraph","content":[{"type":"text","text":"Code: "},{"type":"text","text":"projet atlas","marks":[{"type":"code"}]}]},
        {"type":"paragraph","content":[{"type":"text","text":"Le projet atlas avance.","marks":[{"type":"bold"}]}]}]});
    pages::save_content(&mut v.conn, &a.id, &d).unwrap();
    pages::save_content(&mut v.conn, &b.id, &doc("Rien à voir, Atlasien.")).unwrap();
    let hits = search::unlinked_mentions(&v.conn, &target.id, 10).unwrap();
    assert_eq!(hits.iter().map(|h| h.page_id.as_str()).collect::<Vec<_>>(), vec![a.id.as_str()]);

    assert!(pages::link_mention(&mut v.conn, &a.id, &target.id).unwrap());
    let c = pages::get_content(&v.conn, &a.id).unwrap().data;
    let p2 = &c["content"][1]["content"];
    assert_eq!(p2[0]["text"], "Le ");
    assert_eq!(p2[0]["marks"][0]["type"], "bold");
    assert_eq!(p2[1]["type"], "pageLink");
    assert_eq!(p2[1]["attrs"]["pageId"], target.id.as_str());
    assert_eq!(p2[2]["text"], " avance.");
    // Le code n'est pas touché, et la page n'est plus une mention « non liée ».
    assert_eq!(c["content"][0]["content"][1]["text"], "projet atlas");
    assert!(search::unlinked_mentions(&v.conn, &target.id, 10).unwrap().is_empty());
    assert_eq!(pages::backlinks(&v.conn, &target.id).unwrap().len(), 1);
}

#[test]
fn checkboxes_from_pages_and_toggle() {
    use carnet_lib::checklist;
    let (_dir, mut v) = new_vault();
    let a = pages::create(&v.conn, None, "Courses", "document").unwrap();
    let item = |t: &str, c: bool| json!({"type":"taskItem","attrs":{"checked":c},"content":[{"type":"paragraph","content":[{"type":"text","text":t}]}]});
    let mut nested = item("Fruits", false);
    nested["content"].as_array_mut().unwrap().push(json!({"type":"taskList","content":[item("Pommes", true), item("Poires", false)]}));
    let d = json!({"type":"doc","content":[{"type":"taskList","content":[item("Pain", true), nested]}]});
    pages::save_content(&mut v.conn, &a.id, &d).unwrap();
    let open = checklist::list(&v.conn, false, 100).unwrap();
    assert_eq!(open.iter().map(|c| (c.index, c.text.as_str())).collect::<Vec<_>>(), vec![(1, "Fruits"), (3, "Poires")]);
    assert_eq!(checklist::list(&v.conn, true, 100).unwrap().len(), 4);
    // Mauvais texte attendu = la page a changé : refus.
    assert!(checklist::set(&mut v.conn, &a.id, 3, "Pommes", true).is_err());
    checklist::set(&mut v.conn, &a.id, 3, "Poires", true).unwrap();
    let open = checklist::list(&v.conn, false, 100).unwrap();
    assert_eq!(open.len(), 1);
    assert_eq!(open[0].text, "Fruits");
}

#[test]
fn trash_auto_purge_keeps_recent_pages() {
    let (_dir, mut v) = new_vault();
    let old = pages::create(&v.conn, None, "Ancienne", "document").unwrap();
    let recent = pages::create(&v.conn, None, "Récente", "document").unwrap();
    pages::trash(&v.conn, &old.id).unwrap();
    pages::trash(&v.conn, &recent.id).unwrap();
    // L'ancienne a été jetée il y a 40 jours.
    v.conn.execute("UPDATE pages SET trashed_at = trashed_at - ?2 WHERE id = ?1", rusqlite::params![old.id, 40_i64 * 86_400_000]).unwrap();
    let cutoff = carnet_lib::util::now_ms() - 30 * 86_400_000;
    let r = trash::purge_before(&mut v, cutoff).unwrap();
    assert_eq!(r.pages_deleted, 1);
    let left = trash::list(&v.conn).unwrap().pages;
    assert_eq!(left.len(), 1);
    assert_eq!(left[0].id, recent.id);
    // Rien d'assez vieux : rien ne bouge.
    assert_eq!(trash::purge_before(&mut v, cutoff).unwrap().pages_deleted, 0);
}

#[test]
fn reorder_children_keeps_updated_at() {
    let (_dir, mut v) = new_vault();
    let parent = pages::create(&v.conn, None, "Dossier", "folder").unwrap();
    let b = pages::create(&v.conn, Some(&parent.id), "B", "document").unwrap();
    let a = pages::create(&v.conn, Some(&parent.id), "A", "document").unwrap();
    let outsider = pages::create(&v.conn, None, "Ailleurs", "document").unwrap();
    pages::reorder(&mut v.conn, Some(&parent.id), &[a.id.clone(), b.id.clone(), outsider.id.clone()]).unwrap();
    let all = pages::list(&v.conn).unwrap();
    let get = |id: &str| all.iter().find(|p| p.id == id).unwrap().clone();
    assert!(get(&a.id).position < get(&b.id).position);
    assert_eq!(get(&a.id).updated_at, a.updated_at);
    // Une page qui n'est pas un enfant du dossier n'est pas touchée.
    assert_eq!(get(&outsider.id).position, outsider.position);
}

#[test]
fn text_file_read_strips_bom() {
    let dir = TempDir::new().unwrap();
    let p = dir.path().join("a.csv");
    std::fs::write(&p, "\u{feff}Nom;Prix\nPain;1,2\n").unwrap();
    let s = carnet_lib::commands::text_file_read(p.to_string_lossy().into_owned()).unwrap();
    assert_eq!(s, "Nom;Prix\nPain;1,2\n");
}
