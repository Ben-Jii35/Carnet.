//! Tests V6 : assistant IA. Point central : une page verrouillée n'est jamais envoyée.

use carnet_lib::ai::{self, client, AiRequest, Provider, ProviderKind, Role, Scope, Turn};
use carnet_lib::crypto::KdfParams;
use carnet_lib::{ai_pages, databases, locked, pages, vault::Vault};
use serde_json::json;
use std::io::{Read, Write};
use tempfile::TempDir;

const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };

fn new_vault() -> (TempDir, Vault) {
    let dir = TempDir::new().unwrap();
    let v = Vault::create(dir.path(), "V6").unwrap();
    (dir, v)
}

fn doc(text: &str) -> serde_json::Value {
    json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": text }] }] })
}

fn req(scope: Scope, pages: &[&str], ask: &str) -> AiRequest {
    let messages = vec![Turn { role: Role::User, text: ask.into() }];
    AiRequest { messages, scope, pages: pages.iter().map(|p| p.to_string()).collect(), blocks: None, selection: None, agenda: false }
}

fn found(v: &Vault, query: &str) -> Vec<String> {
    ai_pages::relevant(&v.conn, query, None).unwrap().iter().map(|id| pages::get(&v.conn, id).unwrap().title).collect()
}

#[test]
fn locked_pages_are_never_sent() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Journal", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("secret médical")).unwrap();
    locked::enable(&mut v, &p.id, "mot de passe long", None, FAST).unwrap();
    // Même déverrouillée pour la session, la page est refusée.
    let e = ai::build_prompt(&v.conn, &req(Scope::Page, &[&p.id], "Résume")).unwrap_err();
    assert_eq!(e.to_string(), "Les pages verrouillées ne sont jamais envoyées à l'IA.");
    assert!(ai::page_text(&v.conn, &p.id).is_err());

    // Tout le carnet : ni trouvée, ni nommée, ni envoyée si l'interface la demande quand même.
    let q = pages::create(&v.conn, None, "Santé", "document").unwrap();
    pages::save_content(&mut v.conn, &q.id, &doc("rendez-vous médical mardi")).unwrap();
    assert_eq!(found(&v, "rendez-vous médical secret"), ["Santé"]);
    assert_eq!(ai_pages::relevant(&v.conn, "médical", Some(&p.id)).unwrap(), [q.id.clone()]);
    for scope in [Scope::Vault, Scope::New] {
        let pr = ai::build_prompt(&v.conn, &req(scope, &[&p.id, &q.id], "médical ?")).unwrap();
        assert!(!pr.user.contains("secret") && !pr.user.contains("Journal"));
        assert!(pr.user.contains("<page numero=\"1\">(indisponible)") && pr.user.contains("[1] rendez-vous médical mardi"));
    }
}

#[test]
fn trashed_pages_and_templates_are_excluded() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Ancienne", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("archive projet zèbre")).unwrap();
    let t = pages::create(&v.conn, None, "Modèle zèbre", "document").unwrap();
    v.conn.execute("UPDATE pages SET is_template = 1 WHERE id = ?1", [&t.id]).unwrap();
    pages::trash(&v.conn, &p.id).unwrap();
    assert!(ai::build_prompt(&v.conn, &req(Scope::Page, &[&p.id], "Résume")).is_err());
    assert!(found(&v, "zèbre").is_empty() && ai_pages::titles(&v.conn).unwrap().is_empty());
}

#[test]
fn whole_vault_brings_databases_and_falls_back_to_recent_pages() {
    let (_d, mut v) = new_vault();
    let base = databases::create(&mut v.conn, None, "Dépenses").unwrap();
    let city = databases::add_property(&v.conn, &base.page.id, "Ville", "text", &json!({})).unwrap();
    databases::add_row(&mut v.conn, &base.page.id, "Hôtel", &[(city.id.clone(), json!("Orléans"))].into()).unwrap();
    pages::create(&v.conn, None, "Idées", "document").unwrap();
    // Une fiche trouvée par une colonne amène sa base, pas une page vide.
    assert_eq!(found(&v, "Orléans"), ["Dépenses"]);
    assert!(found(&v, "xylophone").contains(&"Idées".to_string()));
    assert_eq!(ai_pages::titles(&v.conn).unwrap().len(), 2);
}

#[test]
fn database_is_numbered_without_ids_nor_locked_rows() {
    let (_d, mut v) = new_vault();
    let base = databases::create(&mut v.conn, None, "Budget").unwrap();
    let id = base.page.id.clone();
    let status = base.properties.iter().find(|p| p.name == "Statut").unwrap().clone();
    let todo = status.options["choices"][0]["id"].clone();
    let price = databases::add_property(&v.conn, &id, "Prix", "number", &json!({ "format": "euro" })).unwrap();
    databases::add_property(&v.conn, &id, "Double", "formula", &json!({ "expression": "[Prix] * 2" })).unwrap();
    databases::add_row(&mut v.conn, &id, "Train", &[(price.id.clone(), json!(120)), (status.id.clone(), todo.clone())].into()).unwrap();
    let secret = databases::add_row(&mut v.conn, &id, "Cadeau", &[(price.id.clone(), json!(999))].into()).unwrap();
    locked::enable(&mut v, &secret.page.id, "mot de passe long", None, FAST).unwrap();
    databases::add_row(&mut v.conn, &id, "Hôtel", &Default::default()).unwrap();
    let config = json!({ "groupBy": status.id, "filters": [{ "propertyId": status.id, "op": "is", "value": todo }], "sorts": [{ "propertyId": "title", "direction": "asc" }], "totals": { price.id.clone(): "sum" } });
    databases::add_view(&v.conn, &id, "Suivi", "board", &config).unwrap();

    let pr = ai::build_prompt(&v.conn, &req(Scope::Page, &[&id], "Ajoute l'avion")).unwrap();
    assert!(pr.user.contains(r#"[1] {"title":"Train","Prix":120,"#) || pr.user.contains(r#"[1] {"title":"Train","Statut":"À faire","Prix":120}"#), "{}", pr.user);
    assert!(pr.user.contains("[2] (fiche verrouillée)") && pr.user.contains(r#"[3] {"title":"Hôtel"}"#));
    assert!(!pr.user.contains("999") && !pr.user.contains("Cadeau") && !pr.user.contains(&price.id) && !pr.user.contains(todo.as_str().unwrap()));
    assert!(pr.user.contains(r#"{"name":"Double","type":"formula","formula":"[Prix] * 2"}"#));
    assert!(pr.user.contains(r#""groupBy":"Statut""#) && pr.user.contains(r#""totals":{"Prix":"sum"}"#) && pr.user.contains(r#""value":"À faire""#));
    assert!(pr.system.contains("add-row") && !pr.system.contains("add\" node"));
}

#[test]
fn mindmap_and_drawing_are_numbered() {
    let (_d, mut v) = new_vault();
    let m = pages::create(&v.conn, None, "Carte", "mindmap").unwrap();
    let map = json!({ "root": { "id": "root", "text": "Voyage", "children": [
        { "id": "a", "text": "Japon", "color": "#0f7b6c", "children": [{ "id": "b", "text": "Tokyo", "children": [] }] },
        { "id": "c", "text": "Budget", "children": [] },
    ] } });
    pages::save_content(&mut v.conn, &m.id, &map).unwrap();
    let pr = ai::build_prompt(&v.conn, &req(Scope::Page, &[&m.id], "Complète")).unwrap();
    assert!(pr.user.contains("[1] Voyage\n  [2] Japon (couleur #0f7b6c)\n    [3] Tokyo\n  [4] Budget"));

    let d = pages::create(&v.conn, None, "Schéma", "drawing").unwrap();
    let scene = json!({ "appState": {}, "files": {}, "elements": [
        { "id": "x", "type": "rectangle", "x": 0.4, "y": 0, "width": 200, "height": 80, "backgroundColor": "#a5d8ff", "strokeColor": "#1e1e1e" },
        { "id": "xt", "type": "text", "containerId": "x", "text": "Dé\nbut", "originalText": "Début", "x": 5, "y": 5, "width": 10, "height": 10 },
        { "id": "gone", "type": "ellipse", "isDeleted": true, "x": 0, "y": 0, "width": 1, "height": 1 },
        { "id": "y", "type": "text", "text": "Fin", "x": 300, "y": 0, "width": 40, "height": 25 },
        { "id": "z", "type": "arrow", "x": 200, "y": 40, "points": [[0, 0], [90, 5]], "startBinding": { "elementId": "x" }, "endBinding": null },
    ] });
    pages::save_content(&mut v.conn, &d.id, &scene).unwrap();
    let pr = ai::build_prompt(&v.conn, &req(Scope::Page, &[&d.id], "Complète")).unwrap();
    assert!(pr.user.contains(r##"[1] {"type":"rectangle","x":0,"y":0,"width":200,"height":80,"text":"Début","background":"#a5d8ff"}"##), "{}", pr.user);
    assert!(pr.user.contains(r#"[2] {"type":"text","x":300"#) && pr.user.contains(r#"[3] {"type":"arrow","from":1,"x2":290,"y2":45}"#));
}

#[test]
fn long_pages_are_cut_between_elements() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Longue", "document").unwrap();
    let blocks: Vec<_> = (0..200).map(|_| json!({ "type": "paragraph", "content": [{ "type": "text", "text": "mot ".repeat(200) }] })).collect();
    pages::save_content(&mut v.conn, &p.id, &json!({ "type": "doc", "content": blocks })).unwrap();
    let pr = ai::build_prompt(&v.conn, &req(Scope::Page, &[&p.id], "Résume")).unwrap();
    assert!(pr.user.chars().count() < ai::MAX_PAGE_CHARS + 500 && pr.user.contains("éléments sur 200…]"));
}

/// Serveur compatible OpenAI minimal (comme Ollama ou LM Studio) qui répond en flux SSE.
fn fake_server(body: &'static str) -> (String, std::thread::JoinHandle<String>) {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let h = std::thread::spawn(move || {
        let (mut s, _) = listener.accept().unwrap();
        let mut req = Vec::new();
        let mut buf = [0u8; 4096];
        loop {
            let n = s.read(&mut buf).unwrap();
            req.extend_from_slice(&buf[..n]);
            let text = String::from_utf8_lossy(&req).to_string();
            if let Some(i) = text.find("\r\n\r\n") {
                let len = text[..i]
                    .lines()
                    .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|x| x.trim().parse::<usize>().unwrap()))
                    .unwrap_or(0);
                if req.len() >= i + 4 + len {
                    break;
                }
            }
        }
        let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        s.write_all(resp.as_bytes()).unwrap();
        String::from_utf8_lossy(&req).to_string()
    });
    (format!("http://{addr}/v1"), h)
}

#[tokio::test(flavor = "current_thread")]
async fn streams_from_a_local_openai_compatible_server() {
    let (url, h) = fake_server(
        "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"Bon\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"jour\"}}]}\n\ndata: [DONE]\n\n",
    );
    let p = Provider { id: "x".into(), kind: ProviderKind::Ollama, name: "Ollama".into(), base_url: url, model: "llama3.2".into() };
    let prompt = ai::Prompt { system: "sys".into(), user: "salut".into(), ..Default::default() };
    let mut chunks = Vec::new();
    let out = client::stream(&p, None, &prompt, |d| chunks.push(d.to_string())).await.unwrap();
    assert_eq!(out, "Bonjour");
    assert_eq!(chunks, vec!["Bon", "jour"]);
    let raw = h.join().unwrap();
    assert!(raw.starts_with("POST /v1/chat/completions"));
    assert!(raw.contains("\"model\":\"llama3.2\"") && raw.contains("\"stream\":true"));
    assert!(!raw.to_ascii_lowercase().contains("authorization"));
}

#[tokio::test(flavor = "current_thread")]
async fn online_providers_require_a_key() {
    let p = Provider { id: "y".into(), kind: ProviderKind::Openai, name: "OpenAI".into(), base_url: "https://api.openai.com/v1".into(), model: "m".into() };
    let prompt = ai::Prompt { system: String::new(), user: String::new(), ..Default::default() };
    assert!(client::stream(&p, None, &prompt, |_| {}).await.unwrap_err().contains("Clé API manquante"));
}

#[tokio::test(flavor = "current_thread")]
async fn streams_through_the_anthropic_sdk() {
    let (url, h) = fake_server(concat!(
        "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"msg_1\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"claude-opus-5-5\",\"content\":[],\"stop_reason\":null,\"stop_sequence\":null,\"usage\":{\"input_tokens\":5,\"output_tokens\":1}}}\n\n",
        "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n",
        "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"Résumé\"}}\n\n",
        "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\" court\"}}\n\n",
        "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\n",
        "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\",\"stop_sequence\":null},\"usage\":{\"output_tokens\":3}}\n\n",
        "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n",
    ));
    let base = url.trim_end_matches("/v1").to_string();
    let p = Provider { id: "a".into(), kind: ProviderKind::Anthropic, name: "Anthropic".into(), base_url: base, model: "claude-opus-5-5".into() };
    let prompt = ai::Prompt { system: "sys".into(), user: "texte".into(), ..Default::default() };
    let out = client::stream(&p, Some("sk-test".into()), &prompt, |_| {}).await.unwrap();
    assert_eq!(out, "Résumé court");
    let raw = h.join().unwrap().to_ascii_lowercase();
    assert!(raw.starts_with("post /v1/messages"));
    // Le SDK officiel envoie la clé en `authorization: Bearer`.
    assert!(raw.contains("authorization: bearer sk-test"));
    assert!(raw.contains("server-side-fallback-2026-07-01"));
}

#[test]
fn chat_sends_numbered_blocks_and_history() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Courses", "document").unwrap();
    let content = json!({ "type": "doc", "content": [
        { "type": "heading", "attrs": { "level": 1 }, "content": [{ "type": "text", "text": "Samedi" }] },
        { "type": "paragraph", "content": [{ "type": "text", "text": "Acheter du pain" }] },
    ] });
    pages::save_content(&mut v.conn, &p.id, &content).unwrap();
    let turns = [(Role::Assistant, "orpheline"), (Role::User, "Bonjour"), (Role::Assistant, "Salut"), (Role::User, "Ajoute du lait")];
    let mut r = req(Scope::Page, &[&p.id], "");
    r.messages = turns.iter().map(|(role, t)| Turn { role: *role, text: t.to_string() }).collect();
    r.blocks = Some((2, 2));
    r.selection = Some("du pain".into());
    let pr = ai::build_prompt(&v.conn, &r).unwrap();
    assert!(pr.user.contains("titre=\"Courses\"") && pr.user.contains("[1] # Samedi\n\n[2] Acheter du pain"));
    assert!(pr.user.contains("blocs 2 à 2 de la page 1 : « du pain »") && pr.user.ends_with("Demande : Ajoute du lait"));
    assert_eq!(pr.history.iter().map(|m| m.text.as_str()).collect::<Vec<_>>(), ["Bonjour", "Salut"]);
    // Une sélection absente de la page n'est jamais envoyée.
    r.selection = Some("texte inventé".into());
    assert!(!ai::build_prompt(&v.conn, &r).unwrap().user.contains("inventé"));
    // La demande vient toujours de l'utilisateur, et un dossier n'a rien à donner.
    r.messages.pop();
    assert!(ai::build_prompt(&v.conn, &r).is_err());
    let f = pages::create(&v.conn, None, "Dossier", "folder").unwrap();
    assert!(ai::build_prompt(&v.conn, &req(Scope::Page, &[&f.id], "Résume")).is_err());
    // Nouvelle page : possible sans source.
    assert!(ai::build_prompt(&v.conn, &req(Scope::New, &[], "Un budget")).unwrap().system.contains("op=\"create\""));
}

#[test]
fn chat_request_matches_the_interface() {
    let r: AiRequest = serde_json::from_value(json!({
        "messages": [{ "role": "user", "content": "Salut" }], "scope": "vault", "pages": ["p"], "blocks": [1, 3], "selection": null,
    }))
    .unwrap();
    assert!(r.scope == Scope::Vault && r.blocks == Some((1, 3)) && r.messages[0].text == "Salut");
}

#[tokio::test(flavor = "current_thread")]
async fn history_is_sent_to_both_kinds_of_providers() {
    let prompt = ai::Prompt {
        system: "sys".into(),
        history: vec![Turn { role: Role::User, text: "premier".into() }, Turn { role: Role::Assistant, text: "second".into() }],
        user: "troisieme".into(),
    };
    for kind in [ProviderKind::Ollama, ProviderKind::Anthropic] {
        let (url, h) = fake_server("data: [DONE]\n\n");
        let base = if kind == ProviderKind::Anthropic { url.trim_end_matches("/v1").to_string() } else { url };
        let p = Provider { id: "x".into(), kind, name: "x".into(), base_url: base, model: "claude-opus-5-5".into() };
        let _ = client::stream(&p, Some("k".into()), &prompt, |_| {}).await;
        let raw = h.join().unwrap();
        let body: serde_json::Value = serde_json::from_str(raw.split_once("\r\n\r\n").unwrap().1).unwrap();
        let roles: Vec<&str> = body["messages"].as_array().unwrap().iter().map(|m| m["role"].as_str().unwrap()).filter(|r| *r != "system").collect();
        assert_eq!(roles, ["user", "assistant", "user"]);
    }
}
