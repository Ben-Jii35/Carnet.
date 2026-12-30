//! Tests V10 : import Notion (archive ZIP, CSV) et Obsidian (`![[image]]`).

use carnet_lib::{markdown, vault::Vault};
use std::fs;
use std::io::Write;
use tempfile::TempDir;

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V10").unwrap();
    (dir, v)
}

const PNG: &[u8] = &[0x89, b'P', b'N', b'G', 13, 10, 26, 10, 0, 0, 0, 0, 1, 2, 3];
const ID: &str = "0123456789abcdef0123456789abcdef";

fn zip_bytes(entries: &[(&str, &[u8])]) -> Vec<u8> {
    let mut buf = std::io::Cursor::new(Vec::new());
    {
        let mut z = zip::ZipWriter::new(&mut buf);
        let o = zip::write::SimpleFileOptions::default();
        for (name, data) in entries {
            z.start_file(*name, o).unwrap();
            z.write_all(data).unwrap();
        }
        z.finish().unwrap();
    }
    buf.into_inner()
}

#[test]
fn notion_zip_with_nested_part_and_csv() {
    let (_dir, v) = new_vault();
    let tmp = TempDir::new().unwrap();
    let md = format!("# Projet\n\nVoir [Tâche](Projet%20{ID}/T%C3%A2che%20{ID}.md)\n\n![](Projet%20{ID}/img.png)");
    let inner = zip_bytes(&[
        (&format!("Projet {ID}.md"), md.as_bytes()),
        (&format!("Projet {ID}/Tâche {ID}.md"), b"# T\xc3\xa2che\n\nStatut: Fait\n\nCorps"),
        (&format!("Projet {ID}/img.png"), PNG),
        (&format!("Projet {ID}/Base {ID}.csv"), b"Nom,Statut\nA,Fait\n"),
        (&format!("Projet {ID}/Base {ID}_all.csv"), "\u{feff}Nom,Statut\nA,Fait\nB,À faire\n".as_bytes()),
        ("../evil.md", b"non"),
    ]);
    let outer = zip_bytes(&[("Export-abc-Part-1.zip", &inner)]);
    let zpath = tmp.path().join("export.zip");
    fs::write(&zpath, outer).unwrap();

    let tree = markdown::import_dir(&v, &zpath).unwrap();
    let names: Vec<_> = tree.files.iter().map(|f| (f.folders.join("/"), f.name.clone(), f.title.clone())).collect();
    assert_eq!(names, [("".into(), "Projet".into(), "Projet".into()), ("Projet".into(), "Tâche".into(), "Tâche".into())] as [(String, String, String); 2]);
    assert_eq!(tree.files[1].path, format!("Projet {ID}/Tâche {ID}.md"));
    assert!(tree.files[0].markdown.contains("carnet-file:"), "image importée");
    assert_eq!(tree.csvs.len(), 1, "seul le CSV _all est gardé");
    assert_eq!(tree.csvs[0].title, "Base");
    assert!(tree.csvs[0].text.starts_with("Nom,Statut") && tree.csvs[0].text.contains("B,À faire"));
    assert!(!tmp.path().parent().unwrap().join("evil.md").exists());
}

#[test]
fn obsidian_embeds_resolve_by_name() {
    let (_dir, v) = new_vault();
    let root = TempDir::new().unwrap();
    fs::create_dir_all(root.path().join("attachments")).unwrap();
    fs::write(root.path().join("attachments/Photo 1.png"), PNG).unwrap();
    fs::write(root.path().join("Note.md"), "Avant ![[Photo 1.png|300]] après ![[Autre note]]").unwrap();
    let tree = markdown::import_dir(&v, root.path()).unwrap();
    let md = &tree.files[0].markdown;
    assert!(md.contains("![Photo 1.png](carnet-file:"), "{md}");
    assert!(md.contains("![[Autre note]]"), "une note intégrée reste telle quelle");
}

#[test]
fn rejects_plain_files() {
    let (_dir, v) = new_vault();
    let root = TempDir::new().unwrap();
    let f = root.path().join("a.txt");
    fs::write(&f, "x").unwrap();
    assert!(markdown::import_dir(&v, &f).is_err());
}

#[test]
fn pdf_text_and_notes_are_searchable() {
    use carnet_lib::{pages, search};
    let (_dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Lecture", "document").unwrap();
    let doc = serde_json::json!({ "type": "doc", "content": [
        { "type": "paragraph", "content": [{ "type": "text", "text": "Avant" }] },
        { "type": "pdfBlock", "attrs": { "fileId": null, "name": "a.pdf", "text": "photosynthèse chlorophylle",
          "annotations": [{ "page": 1, "rects": [[0, 0, 1, 0.1]], "note": "relire le chapitre" }] } }
    ]});
    assert!(pages::extract_text(&doc).contains("relire le chapitre\nphotosynthèse"));
    pages::save_content(&mut v.conn, &p.id, &doc).unwrap();
    assert_eq!(search::search(&v.conn, "chlorophylle", 10).unwrap().len(), 1);
}

#[test]
fn clip_server_accepts_only_the_extension_with_token() {
    use carnet_lib::clipper::{ClipServer, PORT};
    use std::io::Read;
    use std::net::TcpStream;
    use std::sync::mpsc;
    let server = ClipServer::default();
    let (tx, rx) = mpsc::channel();
    server.start("0123456789abcdef0123456789abcdef".into(), move |c| tx.send(c).unwrap()).unwrap();
    let send = |origin: &str, token: &str| -> String {
        let body = r#"{"url":"https://exemple.fr/a","title":"Article","html":"<p>Bonjour</p>"}"#;
        let mut s = TcpStream::connect(("127.0.0.1", PORT)).unwrap();
        write!(s, "POST /clip HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: {origin}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", body.len()).unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out.lines().next().unwrap_or("").to_string()
    };
    assert!(send("https://site.fr", "0123456789abcdef0123456789abcdef").contains("403"));
    assert!(send("moz-extension://x", "mauvais").contains("401"));
    assert!(send("moz-extension://x", "0123456789abcdef0123456789abcdef").contains("202"));
    let clip = rx.recv_timeout(std::time::Duration::from_secs(2)).unwrap();
    assert_eq!(clip.title, "Article");
    assert!(server.running());
    server.stop();
    assert!(!server.running());
}

#[test]
fn fts_follows_pages_by_rowid() {
    use carnet_lib::{pages, search};
    let (_dir, mut v) = new_vault();
    let a = pages::create(&v.conn, None, "Alpha", "document").unwrap();
    let b = pages::create(&v.conn, None, "Bêta", "document").unwrap();
    for i in 0..5 {
        let d = serde_json::json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": format!("version {i} zygomatique") }] }] });
        pages::save_content(&mut v.conn, &a.id, &d).unwrap();
    }
    pages::rename(&v.conn, &a.id, "Alpha renommée").unwrap();
    let count: i64 = v.conn.query_row("SELECT COUNT(*) FROM pages_fts", [], |r| r.get(0)).unwrap();
    assert_eq!(count, 2, "une seule ligne d'index par page");
    let hits = search::search(&v.conn, "zygomatique", 10).unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].title, "Alpha renommée");
    pages::trash(&v.conn, &b.id).unwrap();
    pages::purge(&v.conn, &b.id).unwrap();
    let count: i64 = v.conn.query_row("SELECT COUNT(*) FROM pages_fts", [], |r| r.get(0)).unwrap();
    assert_eq!(count, 1);
}

#[test]
fn migration_009_realigns_existing_index() {
    use carnet_lib::{pages, search};
    let dir = TempDir::new().unwrap();
    let root = {
        let mut v = Vault::create(dir.path(), "Ancien").unwrap();
        let p = pages::create(&v.conn, None, "Vieille page", "document").unwrap();
        let d = serde_json::json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "ornithorynque" }] }] });
        pages::save_content(&mut v.conn, &p.id, &d).unwrap();
        // État d'avant la migration : index plein texte à des rowid quelconques.
        v.conn.execute_batch("CREATE TEMP TABLE t AS SELECT title, text, page_id FROM pages_fts; DELETE FROM pages_fts;
             INSERT INTO pages_fts (rowid, title, text, page_id) SELECT 999, title, text, page_id FROM t; ALTER TABLE categories DROP COLUMN icon; ALTER TABLE events DROP COLUMN reminder; ALTER TABLE tasks DROP COLUMN notes_secret; ALTER TABLE page_versions DROP COLUMN files; DROP TABLE file_text; DROP TABLE ai_chats; DROP TABLE locked_values; PRAGMA user_version = 8;").unwrap();
        v.root.clone()
    };
    let mut v = Vault::open(&root).unwrap();
    let id: String = v.conn.query_row("SELECT id FROM pages", [], |r| r.get(0)).unwrap();
    let d = serde_json::json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "ornithorynque et castor" }] }] });
    pages::save_content(&mut v.conn, &id, &d).unwrap();
    let count: i64 = v.conn.query_row("SELECT COUNT(*) FROM pages_fts", [], |r| r.get(0)).unwrap();
    assert_eq!(count, 1);
    assert_eq!(search::search(&v.conn, "castor", 10).unwrap().len(), 1);
}
