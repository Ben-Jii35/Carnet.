//! Synchro expérimentale : deux coffres, un dossier partagé, rejeu et conflits.

use carnet_lib::crypto::{Key, KdfParams};
use carnet_lib::sync::engine::{self, Local};
use carnet_lib::sync::transport::{FolderTransport, Transport};
use carnet_lib::{files, pages, search, vault::Vault};
use serde_json::{json, Value};
use tempfile::TempDir;

const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };
const PASS: &str = "une phrase assez longue";

struct Device {
    _dir: TempDir,
    vault: Vault,
    local: Local,
    key: Key,
    name: &'static str,
}

fn doc(text: &str) -> Value {
    json!({"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}]})
}

fn text_of(v: &Vault, id: &str) -> String {
    pages::extract_text(&pages::get_content(&v.conn, id).unwrap().data)
}

fn shared() -> (TempDir, FolderTransport) {
    let d = TempDir::new().unwrap();
    let t = FolderTransport::new(d.path().to_path_buf()).unwrap();
    (d, t)
}

fn device(t: &dyn Transport, space: Option<&str>, name: &'static str) -> Device {
    let dir = TempDir::new().unwrap();
    let vault = Vault::create(dir.path(), name).unwrap();
    let (space, key) = match space {
        None => {
            let id = vault.config.id.clone();
            let k = engine::create_space(t, &id, name, PASS, FAST).unwrap();
            (id, k)
        }
        Some(s) => (s.to_string(), engine::join_space(t, s, PASS).unwrap()),
    };
    let local = Local::open(&dir.path().join("sync-state.db"), &format!("dev{name}"), &space).unwrap();
    Device { _dir: dir, vault, local, key, name }
}

fn sync(d: &mut Device, t: &dyn Transport) -> engine::SyncReport {
    engine::sync_vault(&mut d.vault, &d.local, t, &d.key, d.name).unwrap()
}

#[test]
fn pages_files_and_search_reach_the_other_device() {
    let (_s, t) = shared();
    let mut a = device(&t, None, "A");
    let p = pages::create(&a.vault.conn, None, "Courses", "document").unwrap();
    let img = files::import_bytes(&a.vault, "photo.png", &[0x89, b'P', b'N', b'G', 1, 2, 3]).unwrap();
    let d = json!({"type": "doc", "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": "pommes poires"}]},
        {"type": "image", "attrs": {"fileId": img.id}}
    ]});
    pages::save_content(&mut a.vault.conn, &p.id, &d).unwrap();
    let r = sync(&mut a, &t);
    assert!(r.sent > 0);

    let space = a.local.space.clone();
    let mut b = device(&t, Some(&space), "B");
    let r = sync(&mut b, &t);
    assert!(r.received > 0);
    assert_eq!(r.files, 1);
    assert_eq!(pages::get(&b.vault.conn, &p.id).unwrap().title, "Courses");
    assert_eq!(text_of(&b.vault, &p.id), "pommes poires");
    let f = files::get(&b.vault.conn, &img.id).unwrap().unwrap();
    assert!(files::file_path(&b.vault.files_dir(), &f).is_file());
    assert_eq!(search::search(&b.vault.conn, "poires", 10).unwrap().len(), 1);

    // Pas d'écho : rien de neuf à envoyer de part et d'autre.
    assert_eq!(sync(&mut b, &t).sent, 0);
    let r = sync(&mut a, &t);
    assert_eq!((r.sent, r.received), (0, 0), "B a peut-être renvoyé sa copie");
    assert_eq!(sync(&mut b, &t).received, 0);

    // Une modification sur B revient sur A.
    pages::rename(&b.vault.conn, &p.id, "Courses de la semaine").unwrap();
    sync(&mut b, &t);
    sync(&mut a, &t);
    assert_eq!(pages::get(&a.vault.conn, &p.id).unwrap().title, "Courses de la semaine");
    assert_eq!(search::search(&a.vault.conn, "semaine", 10).unwrap().len(), 1);

    // La suppression définitive aussi.
    pages::purge(&a.vault.conn, &p.id).unwrap();
    sync(&mut a, &t);
    sync(&mut b, &t);
    assert!(pages::get(&b.vault.conn, &p.id).is_err());
    assert!(search::search(&b.vault.conn, "poires", 10).unwrap().is_empty());
}

#[test]
fn concurrent_edits_converge_and_keep_the_loser_in_history() {
    let (_s, t) = shared();
    let mut a = device(&t, None, "A");
    let p = pages::create(&a.vault.conn, None, "Note", "document").unwrap();
    pages::save_content(&mut a.vault.conn, &p.id, &doc("départ")).unwrap();
    sync(&mut a, &t);
    let space = a.local.space.clone();
    let mut b = device(&t, Some(&space), "B");
    sync(&mut b, &t);

    // Hors ligne, chacun modifie la même page.
    pages::save_content(&mut a.vault.conn, &p.id, &doc("version A")).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(5));
    pages::save_content(&mut b.vault.conn, &p.id, &doc("version B")).unwrap();
    sync(&mut a, &t);
    let rb = sync(&mut b, &t);
    let ra = sync(&mut a, &t);
    sync(&mut b, &t);
    assert!(rb.conflicts + ra.conflicts >= 1);
    let ta = text_of(&a.vault, &p.id);
    assert_eq!(ta, text_of(&b.vault, &p.id), "les deux appareils doivent converger");

    // La version écartée est retrouvable dans l'historique, sur l'appareil qui a vu le conflit.
    let loser = if ta == "version A" { "version B" } else { "version A" };
    let in_history = |v: &Vault| -> bool {
        let mut st = v.conn.prepare("SELECT data FROM page_versions WHERE page_id = ?1").unwrap();
        let datas: Vec<Vec<u8>> = st.query_map([&p.id], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect();
        datas.iter().any(|d| String::from_utf8_lossy(d).contains(loser))
    };
    assert!(in_history(&a.vault) || in_history(&b.vault));
    assert!(!a.local.conflicts(10).unwrap().is_empty() || !b.local.conflicts(10).unwrap().is_empty());

    // Plus rien ne circule ensuite.
    assert_eq!(sync(&mut a, &t).sent, 0);
    assert_eq!(sync(&mut b, &t).sent, 0);
}

#[test]
fn tasks_and_three_devices() {
    let (_s, t) = shared();
    let mut a = device(&t, None, "A");
    let space = a.local.space.clone();
    let mut b = device(&t, Some(&space), "B");
    let mut c = device(&t, Some(&space), "C");
    let task = carnet_lib::agenda::task_create(&a.vault.conn, &serde_json::from_value(json!({"title": "Appeler"})).unwrap());
    let task = task.unwrap();
    sync(&mut a, &t);
    sync(&mut b, &t);
    let n: i64 = b.vault.conn.query_row("SELECT COUNT(*) FROM tasks WHERE id = ?1", [&task.id], |r| r.get(0)).unwrap();
    assert_eq!(n, 1);
    b.vault.conn.execute("UPDATE tasks SET done = 1 WHERE id = ?1", [&task.id]).unwrap();
    sync(&mut b, &t);
    sync(&mut c, &t);
    let done: i64 = c.vault.conn.query_row("SELECT done FROM tasks WHERE id = ?1", [&task.id], |r| r.get(0)).unwrap();
    assert_eq!(done, 1, "C reçoit l'état final, quel que soit l'ordre de lecture des journaux");
    let devs = engine::devices(&t, &a.key, &space).unwrap();
    assert_eq!(devs.len(), 3);
}

#[test]
fn journal_is_encrypted_and_passphrase_is_checked() {
    let (dir, t) = shared();
    let mut a = device(&t, None, "A");
    let p = pages::create(&a.vault.conn, None, "Secret de famille", "document").unwrap();
    pages::save_content(&mut a.vault.conn, &p.id, &doc("recette du gâteau")).unwrap();
    sync(&mut a, &t);
    for e in walk(dir.path()) {
        if e.ends_with("space.json") {
            continue;
        }
        let b = std::fs::read(&e).unwrap();
        let s = String::from_utf8_lossy(&b);
        assert!(!s.contains("gâteau") && !s.contains("Secret"), "{} contient du texte en clair", e.display());
    }
    let space = a.local.space.clone();
    let err = engine::join_space(&t, &space, "mauvaise phrase").unwrap_err();
    assert_eq!(err.to_string(), "Phrase secrète incorrecte");
    assert_eq!(engine::list_spaces(&t).unwrap().len(), 1);
}

fn walk(p: &std::path::Path) -> Vec<std::path::PathBuf> {
    let mut out = Vec::new();
    for e in std::fs::read_dir(p).unwrap().flatten() {
        let path = e.path();
        if path.is_dir() {
            out.extend(walk(&path));
        } else {
            out.push(path);
        }
    }
    out
}

/// Serveur WebDAV réel, si `CARNET_TEST_WEBDAV` est défini (ex. `rclone serve webdav`).
#[test]
fn webdav_roundtrip_when_available() {
    let Ok(url) = std::env::var("CARNET_TEST_WEBDAV") else { return };
    let t = carnet_lib::sync::transport::WebDav::new(&url, "u", "p").unwrap();
    let mut a = device(&t, None, "A");
    let p = pages::create(&a.vault.conn, None, "Par WebDAV", "document").unwrap();
    let img = files::import_bytes(&a.vault, "x.png", &[0x89, b'P', b'N', b'G', 9]).unwrap();
    sync(&mut a, &t);
    let space = a.local.space.clone();
    assert!(engine::list_spaces(&t).unwrap().iter().any(|s| s.id == space));
    let mut b = device(&t, Some(&space), "B");
    let r = sync(&mut b, &t);
    assert_eq!(r.files, 1);
    assert!(files::get(&b.vault.conn, &img.id).unwrap().is_some());
    assert_eq!(pages::get(&b.vault.conn, &p.id).unwrap().title, "Par WebDAV");
    assert_eq!(engine::devices(&t, &b.key, &space).unwrap().len(), 2);
}
