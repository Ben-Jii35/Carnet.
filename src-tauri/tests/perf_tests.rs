//! Mesures sur un gros coffre (5 000 pages). Lancer : `cargo test --release --test perf_tests -- --ignored --nocapture`.

use carnet_lib::{pages, search, vault::Vault};
use serde_json::json;
use std::time::Instant;
use tempfile::TempDir;

fn doc(i: usize) -> serde_json::Value {
    let para = format!("Note numéro {i} sur la photosynthèse, les abeilles et le jardinage. ").repeat(20);
    json!({ "type": "doc", "content": (0..10).map(|_| json!({ "type": "paragraph", "content": [{ "type": "text", "text": para }] })).collect::<Vec<_>>() })
}

#[test]
#[ignore]
fn big_vault() {
    let dir = TempDir::new().unwrap();
    let mut v = Vault::create(dir.path(), "Gros").unwrap();
    let t = Instant::now();
    let mut parents: Vec<String> = Vec::new();
    for i in 0..5000 {
        let parent = if i % 10 == 0 { None } else { parents.last().cloned() };
        let p = pages::create(&v.conn, parent.as_deref(), &format!("Page {i}"), "document").unwrap();
        if i % 10 == 0 {
            parents.push(p.id.clone());
        }
        pages::save_content(&mut v.conn, &p.id, &doc(i)).unwrap();
    }
    println!("création + contenu : {:?}", t.elapsed());
    let t = Instant::now();
    let all = pages::list(&v.conn).unwrap();
    println!("pages_list ({}) : {:?}", all.len(), t.elapsed());
    let t = Instant::now();
    let hits = search::search(&v.conn, "photosynthese abeilles", 30).unwrap();
    println!("recherche ({} résultats) : {:?}", hits.len(), t.elapsed());
    let t = Instant::now();
    let hits = search::search(&v.conn, "numéro 4321", 30).unwrap();
    println!("recherche précise ({} résultats) : {:?}", hits.len(), t.elapsed());
    let id = all[2500].id.clone();
    let t = Instant::now();
    for _ in 0..20 {
        pages::save_content(&mut v.conn, &id, &doc(1)).unwrap();
    }
    println!("enregistrement d'une page (moyenne sur 20) : {:?}", t.elapsed() / 20);
}
