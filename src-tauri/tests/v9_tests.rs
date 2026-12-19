//! Tests V9 : historique des versions et duplication de pages.

use carnet_lib::crypto::KdfParams;
use carnet_lib::{db, locked, pages, vault::Vault, versions};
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
    v.conn.execute_batch("DROP TABLE page_versions; PRAGMA user_version = 6;").unwrap();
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
    let c = pages::duplicate(&mut v.conn, &a.id).unwrap();
    assert_eq!(c.title, "A (copie)");
    assert_eq!(c.icon.as_deref(), Some("📘"));
    assert_eq!(pages::get_content(&v.conn, &c.id).unwrap().data, doc("contenu"));
    let mut roots: Vec<_> = pages::list(&v.conn).unwrap().into_iter().filter(|p| p.parent_id.is_none()).collect();
    roots.sort_by(|x, y| x.position.partial_cmp(&y.position).unwrap());
    let order: Vec<_> = roots.iter().map(|p| p.title.as_str()).collect();
    assert_eq!(order, ["A", "A (copie)", "B"]);
    let _ = b;
    let folder = pages::create(&v.conn, None, "Dossier", "folder").unwrap();
    assert!(pages::duplicate(&mut v.conn, &folder.id).is_err());
}

#[test]
fn export_and_import_markdown_tree() {
    use carnet_lib::markdown::{self, ExportEntry};
    let (_dir, v) = new_vault();
    let out = TempDir::new().unwrap();
    let entries = vec![
        ExportEntry { path: "Accueil.md".into(), markdown: "# Accueil\n\nBonjour".into() },
        ExportEntry { path: "Projets/Site.md".into(), markdown: "Le site".into() },
    ];
    assert_eq!(markdown::export_many(&v, out.path(), &entries).unwrap(), 2);
    assert!(out.path().join("Projets/Site.md").is_file());
    assert!(markdown::export_many(&v, out.path(), &[ExportEntry { path: "../evil.md".into(), markdown: String::new() }]).is_err());
    assert_eq!(markdown::safe_relative("a/./b:c.md").unwrap(), std::path::PathBuf::from("a/b_c.md"));

    std::fs::create_dir_all(out.path().join(".obsidian")).unwrap();
    std::fs::write(out.path().join(".obsidian/x.md"), "caché").unwrap();
    std::fs::create_dir_all(out.path().join("Notes 0123456789abcdef0123456789abcdef")).unwrap();
    std::fs::write(out.path().join("Notes 0123456789abcdef0123456789abcdef/Idée 0123456789abcdef0123456789abcdef.md"), "texte").unwrap();
    let files = markdown::import_dir(&v, out.path()).unwrap();
    let names: Vec<_> = files.iter().map(|f| (f.folders.join("/"), f.title.clone())).collect();
    assert_eq!(
        names,
        [("".to_string(), "Accueil".to_string()), ("Notes".to_string(), "Idée".to_string()), ("Projets".to_string(), "Site".to_string())]
    );
    assert_eq!(files[0].markdown.trim(), "Bonjour");
}
