//! Tests V6 : assistant IA. Point central : une page verrouillée n'est jamais envoyée.

use carnet_lib::ai::{self, client, AiRequest, Provider, ProviderKind, Role, Task, Turn};
use carnet_lib::crypto::KdfParams;
use carnet_lib::{locked, pages, vault::Vault};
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

fn req(task: Task, page: Option<&str>, selection: Option<&str>) -> AiRequest {
    AiRequest { task, page_id: page.map(String::from), selection: selection.map(String::from) }
}

fn chat(turns: &[(Role, &str)], blocks: Option<(usize, usize)>) -> Task {
    Task::Chat { messages: turns.iter().map(|(role, t)| Turn { role: *role, text: t.to_string() }).collect(), blocks }
}

#[test]
fn prompt_is_built_from_the_stored_page() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Réunion budget", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("Le budget 2027 augmente de 12 %.")).unwrap();
    let pr = ai::build_prompt(&v.conn, &req(Task::Summarize, Some(&p.id), None)).unwrap();
    assert!(pr.user.contains("Le budget 2027 augmente de 12 %."));
    assert!(pr.user.contains("Réunion budget"));
    // Sélection : acceptée seulement si elle vient de la page.
    let ok = ai::build_prompt(&v.conn, &req(Task::Translate { language: "anglais".into() }, Some(&p.id), Some("budget 2027"))).unwrap();
    assert!(ok.user.contains("budget 2027") && !ok.user.contains("12 %"));
    assert!(ai::build_prompt(&v.conn, &req(Task::Summarize, Some(&p.id), Some("texte inventé"))).is_err());
}

#[test]
fn locked_pages_are_never_sent() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Journal", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("secret médical")).unwrap();
    locked::enable(&mut v, &p.id, "mot de passe long", None, FAST).unwrap();
    // Même déverrouillée pour la session, la page est refusée.
    for task in [Task::Summarize, Task::Continue, Task::Mindmap, Task::Ask { question: "?".into() }, chat(&[(Role::User, "?")], None)] {
        let e = ai::build_prompt(&v.conn, &req(task, Some(&p.id), None)).unwrap_err();
        assert_eq!(e.to_string(), "Les pages verrouillées ne sont jamais envoyées à l'IA.");
    }
    assert!(ai::page_text(&v.conn, &p.id).is_err());

    // Question sur le coffre : la page verrouillée n'est jamais dans le contexte.
    let q = pages::create(&v.conn, None, "Santé", "document").unwrap();
    pages::save_content(&mut v.conn, &q.id, &doc("Rendez-vous médical jeudi")).unwrap();
    let ctx = ai::vault_context(&v.conn, "rendez-vous médical secret").unwrap();
    assert_eq!(ctx.len(), 1);
    assert_eq!(ctx[0].0, "Santé");
    let pr = ai::build_prompt(&v.conn, &req(Task::AskVault { question: "médical ?".into() }, None, None)).unwrap();
    assert!(!pr.user.contains("secret"));
}

#[test]
fn trashed_pages_and_templates_are_excluded() {
    let (_d, mut v) = new_vault();
    let p = pages::create(&v.conn, None, "Ancienne", "document").unwrap();
    pages::save_content(&mut v.conn, &p.id, &doc("archive projet zèbre")).unwrap();
    pages::trash(&v.conn, &p.id).unwrap();
    assert!(ai::build_prompt(&v.conn, &req(Task::Summarize, Some(&p.id), None)).is_err());
    assert!(ai::vault_context(&v.conn, "zèbre").unwrap().is_empty());
}

#[test]
fn mindmap_and_drawing_text_can_be_used() {
    let (_d, mut v) = new_vault();
    let m = pages::create(&v.conn, None, "Carte", "mindmap").unwrap();
    pages::save_content(&mut v.conn, &m.id, &json!({ "root": { "id": "root", "text": "Voyage", "children": [{ "id": "a", "text": "Japon", "children": [] }] } })).unwrap();
    let pr = ai::build_prompt(&v.conn, &req(Task::Summarize, Some(&m.id), None)).unwrap();
    assert!(pr.user.contains("Voyage") && pr.user.contains("Japon"));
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
    let pr = ai::build_prompt(&v.conn, &req(chat(&turns, Some((2, 2))), Some(&p.id), Some("du pain"))).unwrap();
    assert!(pr.user.contains("[1] # Samedi\n\n[2] Acheter du pain"));
    assert!(pr.user.contains("blocs 2 à 2 : « du pain »") && pr.user.ends_with("Demande : Ajoute du lait"));
    assert_eq!(pr.history.iter().map(|m| m.text.as_str()).collect::<Vec<_>>(), ["Bonjour", "Salut"]);
    // Une sélection absente de la page n'est jamais envoyée.
    let pr = ai::build_prompt(&v.conn, &req(chat(&turns, Some((2, 2))), Some(&p.id), Some("texte inventé"))).unwrap();
    assert!(!pr.user.contains("inventé"));
    // La demande vient toujours de l'utilisateur, et seules les pages de texte sont modifiables.
    assert!(ai::build_prompt(&v.conn, &req(chat(&turns[..3], None), Some(&p.id), None)).is_err());
    let m = pages::create(&v.conn, None, "Carte", "mindmap").unwrap();
    assert!(ai::build_prompt(&v.conn, &req(chat(&turns, None), Some(&m.id), None)).is_err());
}

#[test]
fn chat_request_matches_the_interface() {
    let r: AiRequest = serde_json::from_value(json!({
        "task": { "kind": "chat", "messages": [{ "role": "user", "content": "Salut" }], "blocks": [1, 3] },
        "pageId": "p", "selection": null,
    }))
    .unwrap();
    assert!(matches!(r.task, Task::Chat { blocks: Some((1, 3)), ref messages } if messages[0].text == "Salut"));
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
