//! Tests V4 : pages dessin (Excalidraw) et cartes mentales.

use carnet_lib::{files, pages, search, vault::Vault};
use serde_json::json;
use tempfile::TempDir;

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V4").unwrap();
    (dir, v)
}

fn png(seed: u8) -> Vec<u8> {
    let mut b = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
    b.extend([seed; 32]);
    b
}

#[test]
fn new_kinds_get_their_own_format() {
    let (_d, v) = new_vault();
    let d = pages::create(&v.conn, None, "Schéma", "drawing").unwrap();
    let m = pages::create(&v.conn, None, "Idées", "mindmap").unwrap();
    assert_eq!(pages::get_content(&v.conn, &d.id).unwrap().format, "excalidraw-json");
    assert_eq!(pages::get_content(&v.conn, &m.id).unwrap().format, "mindmap-json");
    assert!(pages::create(&v.conn, None, "x", "inconnu").is_err());
}

#[test]
fn drawing_text_is_searchable_and_images_are_ref_counted() {
    let (_d, mut v) = new_vault();
    let page = pages::create(&v.conn, None, "Schéma", "drawing").unwrap();
    let img = files::import_bytes(&v, "photo.png", &png(7)).unwrap();
    let scene = json!({
        "elements": [
            { "id": "a", "type": "text", "text": "Architecture réseau" },
            { "id": "b", "type": "text", "text": "supprimé", "isDeleted": true },
            { "id": "c", "type": "image", "fileId": "ex1" }
        ],
        "appState": {},
        "files": { "ex1": { "vaultFileId": img.id, "mimeType": "image/png" } }
    });
    pages::save_content(&mut v.conn, &page.id, &scene).unwrap();
    assert_eq!(files::ref_count(&v.conn, &img.id).unwrap(), 1);
    let hits = search::search(&v.conn, "reseau", 10).unwrap();
    assert_eq!(hits.len(), 1);
    assert!(search::search(&v.conn, "supprimé", 10).unwrap().is_empty());

    // L'image retirée de la scène n'est plus référencée.
    let scene2 = json!({ "elements": [{ "id": "c", "type": "image", "fileId": "ex1", "isDeleted": true }],
                         "appState": {}, "files": scene["files"] });
    pages::save_content(&mut v.conn, &page.id, &scene2).unwrap();
    assert_eq!(files::ref_count(&v.conn, &img.id).unwrap(), 0);
}

#[test]
fn mindmap_text_and_links() {
    let (_d, mut v) = new_vault();
    let target = pages::create(&v.conn, None, "Cible", "document").unwrap();
    let m = pages::create(&v.conn, None, "Carte", "mindmap").unwrap();
    let doc = json!({ "root": { "id": "root", "text": "Projet", "children": [
        { "id": "n1", "text": "Budget", "children": [] },
        { "id": "n2", "text": "Équipe", "pageId": target.id, "children": [
            { "id": "n3", "text": "Recrutement", "children": [] }
        ]}
    ]}});
    pages::save_content(&mut v.conn, &m.id, &doc).unwrap();
    assert_eq!(pages::mindmap_text(&doc), "Projet\n  Budget\n  Équipe\n    Recrutement");
    assert_eq!(search::search(&v.conn, "recrut", 10).unwrap().len(), 1);
    assert_eq!(pages::backlinks(&v.conn, &target.id).unwrap().len(), 1);
}

#[test]
fn content_must_match_page_kind() {
    let (_d, mut v) = new_vault();
    let m = pages::create(&v.conn, None, "Carte", "mindmap").unwrap();
    let tiptap = json!({ "type": "doc", "content": [] });
    assert!(pages::save_content(&mut v.conn, &m.id, &tiptap).is_err());
    let d = pages::create(&v.conn, None, "Doc", "document").unwrap();
    assert!(pages::save_content(&mut v.conn, &d.id, &json!({ "elements": [] })).is_err());
    assert!(pages::save_content(&mut v.conn, &d.id, &tiptap).is_ok());
}
