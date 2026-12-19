//! Tests V5 : pages verrouillées (chiffrement au repos).

use carnet_lib::crypto::KdfParams;
use carnet_lib::{files, locked, pages, search, trash, vault::Vault};
use rusqlite::params;
use serde_json::{json, Value};
use std::fs;
use tempfile::TempDir;

const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };
const PW: &str = "mot de passe solide";

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V5").unwrap();
    (dir, v)
}

fn png(seed: u8) -> Vec<u8> {
    let mut b = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
    b.extend([seed; 64]);
    b
}

fn doc(text: &str, image: Option<&str>) -> Value {
    let mut content = vec![json!({ "type": "paragraph", "content": [{ "type": "text", "text": text }] })];
    if let Some(i) = image {
        content.push(json!({ "type": "image", "attrs": { "fileId": i, "src": "" } }));
    }
    json!({ "type": "doc", "content": content })
}

/// Contenu brut stocké dans la base pour la page.
fn raw(v: &Vault, id: &str) -> (String, Vec<u8>, String) {
    v.conn
        .query_row("SELECT format, data, text FROM page_content WHERE page_id = ?1", [id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .unwrap()
}

fn contains(hay: &[u8], needle: &[u8]) -> bool {
    hay.windows(needle.len()).any(|w| w == needle)
}

#[test]
fn locking_encrypts_content_and_images_at_rest() {
    let (dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Journal intime", "document").unwrap();
    let img = files::import_bytes(&v, "photo.png", &png(9)).unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("Mon secret absolu", Some(&img.id))).unwrap();
    assert_eq!(search::search(&v.conn, "secret", 10).unwrap().len(), 1);

    let meta = locked::enable(&mut v, &p.id, PW, Some("le chat"), FAST).unwrap();
    assert!(meta.is_locked);
    let (format, data, text) = raw(&v, &p.id);
    assert_eq!(format, "encrypted");
    assert_eq!(text, "");
    assert!(!contains(&data, b"secret"));
    // Aucune trace en clair dans les fichiers de la base (pages libres, index, journal).
    for f in ["vault.db", "vault.db-wal"] {
        if let Ok(bytes) = fs::read(dir.path().join("V5").join(f)) {
            assert!(!contains(&bytes, b"secret absolu"), "texte en clair trouvé dans {f}");
        }
    }
    // L'image originale (utilisée par cette seule page) est effacée tout de suite.
    assert!(files::get(&v.conn, &img.id).unwrap().is_none());
    // Plus aucune donnée dérivée en clair.
    assert!(search::search(&v.conn, "secret", 10).unwrap().is_empty());
    assert_eq!(files::ref_count(&v.conn, &img.id).unwrap(), 0);

    // L'image est copiée chiffrée ; l'originale part au vidage de la corbeille.
    let content = locked::get_content(&mut v, &p.id).unwrap();
    let enc_id = content.data["content"][1]["attrs"]["fileId"].as_str().unwrap().to_string();
    assert!(locked::is_locked_file_id(&enc_id));
    let on_disk = fs::read(dir.path().join("V5/files/attachments").join(format!("{enc_id}.bin"))).unwrap();
    assert!(!contains(&on_disk, &png(9)[8..40]));
    trash::empty(&mut v).unwrap();
    assert!(files::get(&v.conn, &img.id).unwrap().is_none());
    assert_eq!(locked::read_file(&mut v, &enc_id).unwrap().bytes, png(9));
    assert_eq!(locked::hint(&v.conn, &p.id).unwrap().as_deref(), Some("le chat"));
}

#[test]
fn wrong_password_and_relock_deny_access() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Codes", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("1234", None)).unwrap();
    locked::enable(&mut v, &p.id, PW, None, FAST).unwrap();
    v.keys.clear();
    assert!(locked::get_content(&mut v, &p.id).is_err());
    assert!(pages::get_content(&v.conn, &p.id).is_err());
    assert!(locked::save_content(&mut v, &p.id, &doc("écrasé", None)).is_err());
    assert_eq!(locked::unlock(&mut v, &p.id, "mauvais mot de passe").unwrap_err().to_string(), "Mot de passe incorrect");
    locked::unlock(&mut v, &p.id, PW).unwrap();
    assert_eq!(locked::get_content(&mut v, &p.id).unwrap().data, doc("1234", None));
}

#[test]
fn keys_do_not_survive_reopening_the_vault() {
    let (dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Secret", "document").unwrap();
    locked::enable(&mut v, &p.id, PW, None, FAST).unwrap();
    locked::save_content(&mut v, &p.id, &doc("modifié", None)).unwrap();
    drop(v);
    let mut v = Vault::open(&dir.path().join("V5")).unwrap();
    assert!(locked::get_content(&mut v, &p.id).is_err());
    locked::unlock(&mut v, &p.id, PW).unwrap();
    assert_eq!(locked::get_content(&mut v, &p.id).unwrap().data, doc("modifié", None));
}

#[test]
fn tampering_or_moving_ciphertext_is_detected() {
    let (_d, mut v) = new_vault();
    let a = pages::create(&v.conn, None, "A", "document").unwrap();
    let b = pages::create(&v.conn, None, "B", "document").unwrap();
    locked::enable(&mut v, &a.id, PW, None, FAST).unwrap();
    locked::enable(&mut v, &b.id, PW, None, FAST).unwrap();
    // Copier le contenu chiffré de A dans B : refusé (données associées liées à la page).
    let (_, blob_a, _) = raw(&v, &a.id);
    v.conn.execute("UPDATE page_content SET data = ?2 WHERE page_id = ?1", params![b.id, blob_a]).unwrap();
    assert!(locked::get_content(&mut v, &b.id).is_err());
    let mut bad = blob_a.clone();
    let n = bad.len() - 3;
    bad[n] ^= 0x40;
    v.conn.execute("UPDATE page_content SET data = ?2 WHERE page_id = ?1", params![a.id, bad]).unwrap();
    assert!(locked::get_content(&mut v, &a.id).is_err());
}

#[test]
fn change_password_then_disable_restores_plain_page() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Notes", "document").unwrap();
    let img = files::import_bytes(&v, "a.png", &png(3)).unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("texte", Some(&img.id))).unwrap();
    locked::enable(&mut v, &p.id, PW, None, FAST).unwrap();
    assert!(locked::change_password(&mut v, &p.id, "faux mot de passe", "nouveau mot de passe", None).is_err());
    locked::change_password(&mut v, &p.id, PW, "nouveau mot de passe", None).unwrap();
    v.keys.clear();
    assert!(locked::unlock(&mut v, &p.id, PW).is_err());
    let meta = locked::disable(&mut v, &p.id, "nouveau mot de passe").unwrap();
    assert!(!meta.is_locked);
    let c = pages::get_content(&v.conn, &p.id).unwrap();
    assert_eq!(c.data["content"][1]["attrs"]["fileId"], json!(img.id));
    assert_eq!(files::ref_count(&v.conn, &img.id).unwrap(), 1);
    assert_eq!(search::search(&v.conn, "texte", 10).unwrap().len(), 1);
    let n: i64 = v.conn.query_row("SELECT COUNT(*) FROM locked_files", [], |r| r.get(0)).unwrap();
    assert_eq!(n, 0);
}

#[test]
fn locked_files_follow_page_lifecycle_and_cleanup() {
    let (dir, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Pièces", "document").unwrap();
    locked::enable(&mut v, &p.id, PW, None, FAST).unwrap();
    let f = locked::import_file(&mut v, &p.id, "contrat.pdf", b"%PDF-1.7 confidentiel").unwrap();
    locked::save_content(&mut v, &p.id, &json!({ "type": "doc", "content": [{ "type": "fileBlock", "attrs": { "fileId": f.id } }] })).unwrap();
    // Analyse de nettoyage : le fichier chiffré n'est pas « inconnu ».
    assert!(files::scan(&v).unwrap().untracked_files.is_empty());
    let path = dir.path().join("V5/files/attachments").join(format!("{}.bin", f.id));
    assert!(path.is_file());
    // Retiré du document : orphelin, effacé au vidage de la corbeille.
    locked::save_content(&mut v, &p.id, &doc("vide", None)).unwrap();
    trash::empty(&mut v).unwrap();
    assert!(!path.is_file());
    // Page supprimée définitivement : ses fichiers chiffrés aussi.
    let g = locked::import_file(&mut v, &p.id, "b.txt", b"abc").unwrap();
    let gpath = dir.path().join("V5/files/attachments").join(format!("{}.bin", g.id));
    pages::trash(&v.conn, &p.id).unwrap();
    trash::empty(&mut v).unwrap();
    assert!(!gpath.is_file());
}

#[test]
fn drawings_and_mindmaps_can_be_locked() {
    let (_d, mut v) = new_vault();
    let m = pages::create(&v.conn, None, "Carte", "mindmap").unwrap();
    let docm = json!({ "root": { "id": "root", "text": "Plan secret", "children": [] } });
    pages::save_content(&mut v.conn, &m.id, &docm).unwrap();
    locked::enable(&mut v, &m.id, PW, None, FAST).unwrap();
    let c = locked::get_content(&mut v, &m.id).unwrap();
    assert_eq!(c.format, "mindmap-json");
    assert_eq!(c.data, docm);
    assert!(locked::save_content(&mut v, &m.id, &doc("pas une carte", None)).is_err());
    let db = carnet_lib::databases::create(&mut v.conn, None, "Base").unwrap();
    assert!(locked::enable(&mut v, &db.page.id, PW, None, FAST).is_err());
    assert!(locked::enable(&mut v, &m.id, PW, None, FAST).is_err());
    let short = pages::create(&v.conn, None, "x", "document").unwrap();
    assert!(locked::enable(&mut v, &short.id, "court", None, FAST).is_err());
}
