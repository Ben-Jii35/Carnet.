//! Web clipper : télécharger une page ou une image du web, et petit serveur local qui reçoit
//! les pages envoyées par l'extension de navigateur.
//!
//! Le serveur n'écoute que sur `127.0.0.1`, est coupé par défaut, et exige le jeton affiché
//! dans les paramètres. Les requêtes venant d'une page web (en-tête `Origin` http/https) sont
//! refusées : seule l'extension (origine `chrome-extension://` ou `moz-extension://`) peut écrire.

use crate::error::{AppError, Result};
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const PORT: u16 = 47321;
const MAX_PAGE: usize = 8 * 1024 * 1024;
const MAX_IMAGE: usize = 20 * 1024 * 1024;
const MAX_CLIP: usize = 16 * 1024 * 1024;

fn http_url(url: &str) -> Result<reqwest::Url> {
    let u = reqwest::Url::parse(url.trim()).map_err(|_| AppError::Invalid("Adresse web invalide".into()))?;
    if !matches!(u.scheme(), "http" | "https") {
        return Err(AppError::Invalid("Seules les adresses http et https sont acceptées".into()));
    }
    Ok(u)
}

fn client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .user_agent("Mozilla/5.0 (compatible; Carnet web clipper)")
        .build()
        .map_err(|e| AppError::Invalid(e.to_string()))
}

async fn read_limited(resp: reqwest::Response, max: usize) -> Result<Vec<u8>> {
    use futures_util::StreamExt;
    if resp.content_length().is_some_and(|n| n as usize > max) {
        return Err(AppError::Invalid("Fichier trop volumineux".into()));
    }
    let mut out = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| AppError::Invalid(format!("Téléchargement interrompu : {e}")))?;
        if out.len() + chunk.len() > max {
            return Err(AppError::Invalid("Fichier trop volumineux".into()));
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchedPage {
    /// Adresse finale, après redirections.
    pub url: String,
    pub html: String,
}

/// Télécharge le HTML d'une page. Rien d'autre que l'adresse n'est envoyé (pas de cookies).
pub async fn fetch_page(url: &str) -> Result<FetchedPage> {
    let u = http_url(url)?;
    let resp = client()?
        .get(u)
        .header("accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5")
        .header("accept-language", "fr,en;q=0.8")
        .send()
        .await
        .map_err(|e| AppError::Invalid(format!("Page injoignable : {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Invalid(format!("La page a répondu {}", resp.status())));
    }
    let ctype = resp.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_lowercase();
    if !ctype.is_empty() && !ctype.contains("html") && !ctype.contains("xml") && !ctype.starts_with("text/") {
        return Err(AppError::Invalid("Cette adresse n'est pas une page web".into()));
    }
    let final_url = resp.url().to_string();
    let bytes = read_limited(resp, MAX_PAGE).await?;
    Ok(FetchedPage { url: final_url, html: decode_html(&bytes, &ctype) })
}

/// Décodage : UTF-8 par défaut, Latin-1 si la page le déclare et que l'UTF-8 échoue.
fn decode_html(bytes: &[u8], ctype: &str) -> String {
    match std::str::from_utf8(bytes) {
        Ok(s) => s.to_string(),
        Err(_) if ctype.contains("8859") || ctype.contains("1252") || !ctype.contains("utf") => bytes.iter().map(|&b| b as char).collect(),
        Err(_) => String::from_utf8_lossy(bytes).into_owned(),
    }
}

/// Télécharge une image et renvoie ses octets avec un nom de fichier plausible.
pub async fn fetch_image(url: &str) -> Result<(String, Vec<u8>)> {
    let u = http_url(url)?;
    let resp = client()?.get(u.clone()).header("accept", "image/*").send().await.map_err(|e| AppError::Invalid(e.to_string()))?;
    if !resp.status().is_success() {
        return Err(AppError::Invalid(format!("Image : réponse {}", resp.status())));
    }
    let ctype = resp.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_lowercase();
    if !ctype.starts_with("image/") {
        return Err(AppError::Invalid("Ce n'est pas une image".into()));
    }
    let bytes = read_limited(resp, MAX_IMAGE).await?;
    Ok((image_name(&u, &ctype), bytes))
}

fn image_name(u: &reqwest::Url, ctype: &str) -> String {
    let last = u.path_segments().and_then(|mut s| s.next_back()).filter(|s| !s.is_empty()).unwrap_or("image");
    let last = crate::util::percent_decode(last);
    let has_ext = last.rsplit_once('.').is_some_and(|(_, e)| matches!(e.to_lowercase().as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "avif" | "bmp"));
    if has_ext {
        return last;
    }
    let ext = match ctype.split(';').next().unwrap_or("").trim() {
        "image/png" => "png",
        "image/gif" => "gif",
        "image/webp" => "webp",
        "image/svg+xml" => "svg",
        "image/avif" => "avif",
        _ => "jpg",
    };
    format!("{last}.{ext}")
}

// ---------- Serveur local pour l'extension ----------

/// Page envoyée par l'extension (déjà simplifiée par Readability dans le navigateur).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Clip {
    pub url: String,
    #[serde(default)]
    pub title: String,
    /// HTML de l'article (ou de la sélection).
    pub html: String,
    #[serde(default)]
    pub byline: Option<String>,
    #[serde(default)]
    pub site_name: Option<String>,
    /// Vrai si seule la sélection a été envoyée.
    #[serde(default)]
    pub selection: bool,
}

#[derive(Default)]
pub struct ClipServer {
    stop: Mutex<Option<Arc<AtomicBool>>>,
}

pub struct Request {
    pub method: String,
    pub path: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Request {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }
}

/// Lecture d'une requête HTTP/1.1 minimale (ligne, en-têtes, corps `Content-Length`).
pub fn read_request(stream: impl Read) -> Result<Request> {
    let mut r = BufReader::new(stream.take((MAX_CLIP + 64 * 1024) as u64));
    let mut line = String::new();
    r.read_line(&mut line)?;
    let mut parts = line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let path = parts.next().unwrap_or("").to_string();
    let mut headers = Vec::new();
    loop {
        let mut h = String::new();
        if r.read_line(&mut h)? == 0 || h == "\r\n" || h == "\n" {
            break;
        }
        if headers.len() > 100 {
            return Err(AppError::Invalid("trop d'en-têtes".into()));
        }
        if let Some((k, v)) = h.split_once(':') {
            headers.push((k.trim().to_string(), v.trim().to_string()));
        }
    }
    let len: usize = headers.iter().find(|(k, _)| k.eq_ignore_ascii_case("content-length")).and_then(|(_, v)| v.parse().ok()).unwrap_or(0);
    if len > MAX_CLIP {
        return Err(AppError::Invalid("page trop volumineuse".into()));
    }
    let mut body = vec![0; len];
    r.read_exact(&mut body)?;
    Ok(Request { method, path, headers, body })
}

pub enum Outcome {
    Reply(u16, &'static str),
    Clip(Clip),
}

/// Décide de la réponse à une requête ; un clip valide est transmis à l'application.
pub fn handle(req: &Request, token: &str) -> Outcome {
    let origin = req.header("origin").unwrap_or("");
    if origin.starts_with("http://") || origin.starts_with("https://") {
        return Outcome::Reply(403, r#"{"error":"origin"}"#);
    }
    match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/ping") => Outcome::Reply(200, r#"{"app":"carnet","ok":true}"#),
        ("POST", "/clip") => {
            let auth = req.header("authorization").unwrap_or("");
            let given = auth.strip_prefix("Bearer ").unwrap_or("");
            if token.is_empty() || !constant_eq(given.as_bytes(), token.as_bytes()) {
                return Outcome::Reply(401, r#"{"error":"token"}"#);
            }
            match serde_json::from_slice::<Clip>(&req.body) {
                Ok(c) if http_url(&c.url).is_ok() && !c.html.trim().is_empty() => Outcome::Clip(c),
                _ => Outcome::Reply(400, r#"{"error":"payload"}"#),
            }
        }
        _ => Outcome::Reply(404, r#"{"error":"not found"}"#),
    }
}

fn constant_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn reply(mut s: &TcpStream, code: u16, body: &str) {
    let text = match code {
        200 => "OK",
        202 => "Accepted",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        _ => "Not Found",
    };
    let _ = write!(s, "HTTP/1.1 {code} {text}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
    let _ = s.flush();
    let _ = s.shutdown(Shutdown::Both);
}

impl ClipServer {
    /// Démarre (ou redémarre) l'écoute sur 127.0.0.1. `on_clip` reçoit chaque page acceptée.
    pub fn start(&self, token: String, on_clip: impl Fn(Clip) + Send + Sync + 'static) -> Result<()> {
        self.stop();
        let listener = TcpListener::bind(("127.0.0.1", PORT)).map_err(|e| AppError::Invalid(format!("Port {PORT} indisponible : {e}")))?;
        listener.set_nonblocking(true)?;
        let stop = Arc::new(AtomicBool::new(false));
        *self.stop.lock().map_err(|_| AppError::Invalid("verrou".into()))? = Some(stop.clone());
        let on_clip = Arc::new(on_clip);
        std::thread::spawn(move || {
            while !stop.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let token = token.clone();
                        let on_clip = on_clip.clone();
                        std::thread::spawn(move || {
                            let _ = stream.set_nonblocking(false);
                            let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
                            match read_request(&stream) {
                                Ok(req) => match handle(&req, &token) {
                                    Outcome::Reply(code, body) => reply(&stream, code, body),
                                    Outcome::Clip(c) => {
                                        on_clip(c);
                                        reply(&stream, 202, r#"{"ok":true}"#);
                                    }
                                },
                                Err(_) => reply(&stream, 400, r#"{"error":"request"}"#),
                            }
                        });
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(150)),
                    Err(_) => std::thread::sleep(Duration::from_millis(500)),
                }
            }
        });
        Ok(())
    }

    pub fn stop(&self) {
        if let Ok(mut s) = self.stop.lock() {
            if let Some(flag) = s.take() {
                flag.store(true, Ordering::Relaxed);
                // Laisse le temps au fil d'écoute de libérer le port avant un redémarrage.
                std::thread::sleep(Duration::from_millis(200));
            }
        }
    }

    pub fn running(&self) -> bool {
        self.stop.lock().map(|s| s.is_some()).unwrap_or(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> Request {
        Request { method: method.into(), path: path.into(), headers: headers.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(), body: body.as_bytes().to_vec() }
    }

    #[test]
    fn parses_raw_request() {
        let raw = "POST /clip HTTP/1.1\r\nHost: x\r\nContent-Length: 4\r\nAuthorization: Bearer t\r\n\r\nabcdEXTRA";
        let r = read_request(raw.as_bytes()).unwrap();
        assert_eq!((r.method.as_str(), r.path.as_str(), r.body.as_slice()), ("POST", "/clip", b"abcd".as_slice()));
        assert_eq!(r.header("authorization"), Some("Bearer t"));
    }

    #[test]
    fn checks_token_origin_and_payload() {
        let body = r#"{"url":"https://exemple.fr/a","title":"A","html":"<p>x</p>"}"#;
        let ok = req("POST", "/clip", &[("Authorization", "Bearer secret"), ("Origin", "chrome-extension://abc")], body);
        assert!(matches!(handle(&ok, "secret"), Outcome::Clip(c) if c.title == "A"));
        assert!(matches!(handle(&ok, "autre"), Outcome::Reply(401, _)));
        assert!(matches!(handle(&ok, ""), Outcome::Reply(401, _)), "sans jeton configuré, rien n'est accepté");
        let web = req("POST", "/clip", &[("Authorization", "Bearer secret"), ("Origin", "https://malveillant.fr")], body);
        assert!(matches!(handle(&web, "secret"), Outcome::Reply(403, _)));
        let bad = req("POST", "/clip", &[("Authorization", "Bearer secret")], r#"{"url":"file:///etc/passwd","html":"x"}"#);
        assert!(matches!(handle(&bad, "secret"), Outcome::Reply(400, _)));
        assert!(matches!(handle(&req("GET", "/ping", &[], ""), "secret"), Outcome::Reply(200, _)));
    }

    #[test]
    fn image_names() {
        let u = reqwest::Url::parse("https://x.fr/img/photo%201.webp?w=200").unwrap();
        assert_eq!(image_name(&u, "image/webp"), "photo 1.webp");
        let u = reqwest::Url::parse("https://x.fr/render").unwrap();
        assert_eq!(image_name(&u, "image/png"), "render.png");
    }
}
