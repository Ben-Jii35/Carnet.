//! Où vit le journal partagé : un dossier (Syncthing, Dropbox, Drive…) ou un serveur WebDAV.
//!
//! Chaque appareil n'écrit que ses propres fichiers : deux appareils ne modifient jamais
//! le même fichier, donc l'outil de synchronisation de fichiers ne crée pas de conflit.

use crate::error::{AppError, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

/// Réglage du transport, tel qu'il est enregistré sur l'appareil.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum TransportConfig {
    /// Dossier local synchronisé par un autre outil.
    Folder { path: String },
    /// Serveur WebDAV (Nextcloud, ownCloud, NAS…). `url` pointe vers un dossier.
    #[serde(rename_all = "camelCase")]
    Webdav { url: String, username: String, password: String },
}

/// Accès élémentaire au stockage partagé. Les chemins sont relatifs, séparés par `/`.
pub trait Transport: Send + Sync {
    /// Contenu du fichier, ou `None` s'il n'existe pas.
    fn read(&self, path: &str) -> Result<Option<Vec<u8>>>;
    /// Écrit le fichier (en créant les dossiers parents).
    fn write(&self, path: &str, data: &[u8]) -> Result<()>;
    /// Noms des entrées d'un dossier (vide s'il n'existe pas).
    fn list(&self, dir: &str) -> Result<Vec<String>>;
    fn exists(&self, path: &str) -> Result<bool> {
        Ok(self.read(path)?.is_some())
    }
}

pub fn open(cfg: &TransportConfig) -> Result<Box<dyn Transport>> {
    Ok(match cfg {
        TransportConfig::Folder { path } => Box::new(FolderTransport::new(PathBuf::from(path))?),
        TransportConfig::Webdav { url, username, password } => {
            Box::new(WebDav::new(url, username, password)?)
        }
    })
}

fn check_rel(path: &str) -> Result<()> {
    if path.split('/').any(|s| s.is_empty() || s == "." || s == "..") {
        return Err(AppError::Invalid(format!("Chemin de synchro invalide : {path}")));
    }
    Ok(())
}

// ---------- Dossier ----------

pub struct FolderTransport {
    root: PathBuf,
}

impl FolderTransport {
    pub fn new(root: PathBuf) -> Result<Self> {
        if !root.is_dir() {
            return Err(AppError::Invalid(format!("Le dossier {} n'existe pas", root.display())));
        }
        Ok(Self { root })
    }

    fn abs(&self, path: &str) -> Result<PathBuf> {
        check_rel(path)?;
        Ok(path.split('/').fold(self.root.clone(), |p, s| p.join(s)))
    }
}

impl Transport for FolderTransport {
    fn read(&self, path: &str) -> Result<Option<Vec<u8>>> {
        match fs::read(self.abs(path)?) {
            Ok(b) => Ok(Some(b)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    fn write(&self, path: &str, data: &[u8]) -> Result<()> {
        let dest = self.abs(path)?;
        let dir = dest.parent().expect("chemin avec parent");
        fs::create_dir_all(dir)?;
        // Écriture atomique : un outil de synchro ne voit jamais un fichier à moitié écrit.
        let tmp = dir.join(format!(".{}.tmp", crate::util::new_id()));
        fs::write(&tmp, data)?;
        fs::rename(&tmp, &dest)?;
        Ok(())
    }

    fn list(&self, dir: &str) -> Result<Vec<String>> {
        let p = self.abs(dir)?;
        let entries = match fs::read_dir(&p) {
            Ok(e) => e,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(e.into()),
        };
        let mut out = Vec::new();
        for e in entries.flatten() {
            if let Some(n) = e.file_name().to_str() {
                if !n.starts_with('.') {
                    out.push(n.to_string());
                }
            }
        }
        out.sort();
        Ok(out)
    }
}

// ---------- WebDAV ----------

pub struct WebDav {
    base: String,
    user: String,
    pass: String,
    client: reqwest::blocking::Client,
}

impl WebDav {
    pub fn new(url: &str, user: &str, pass: &str) -> Result<Self> {
        let url = url.trim();
        if !(url.starts_with("https://") || url.starts_with("http://")) {
            return Err(AppError::Invalid("L'adresse WebDAV doit commencer par https://".into()));
        }
        let client = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(60))
            .build()
            .map_err(|e| AppError::Invalid(format!("Client WebDAV : {e}")))?;
        Ok(Self { base: url.trim_end_matches('/').to_string(), user: user.into(), pass: pass.into(), client })
    }

    fn url(&self, path: &str) -> String {
        let enc: Vec<String> = path.split('/').map(encode_segment).collect();
        format!("{}/{}", self.base, enc.join("/"))
    }

    fn req(&self, method: &str, url: &str) -> reqwest::blocking::RequestBuilder {
        let m = reqwest::Method::from_bytes(method.as_bytes()).expect("méthode HTTP");
        let r = self.client.request(m, url);
        if self.user.is_empty() { r } else { r.basic_auth(&self.user, Some(&self.pass)) }
    }

    fn mkcol_parents(&self, path: &str) -> Result<()> {
        let parts: Vec<&str> = path.split('/').collect();
        // Le dossier de base d'abord (créé s'il manque), puis chaque niveau.
        let dirs = std::iter::once(format!("{}/", self.base))
            .chain((1..parts.len()).map(|i| format!("{}/", self.url(&parts[..i].join("/")))));
        for dir in dirs {
            let res = self.req("MKCOL", &dir).send().map_err(net)?;
            let s = res.status().as_u16();
            // 201 créé, 405 existe déjà ; certains serveurs renvoient 301 ou 409.
            if !(res.status().is_success() || s == 405 || s == 301) {
                return Err(http_err("MKCOL", s));
            }
        }
        Ok(())
    }
}

fn net(e: reqwest::Error) -> AppError {
    AppError::Invalid(format!("Serveur WebDAV injoignable : {e}"))
}

fn http_err(what: &str, status: u16) -> AppError {
    match status {
        401 | 403 => AppError::Invalid("WebDAV : identifiant ou mot de passe refusé".into()),
        _ => AppError::Invalid(format!("WebDAV : {what} a échoué (HTTP {status})")),
    }
}

fn encode_segment(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

impl Transport for WebDav {
    fn read(&self, path: &str) -> Result<Option<Vec<u8>>> {
        check_rel(path)?;
        let res = self.req("GET", &self.url(path)).send().map_err(net)?;
        match res.status().as_u16() {
            404 => Ok(None),
            s if res.status().is_success() => {
                let _ = s;
                Ok(Some(res.bytes().map_err(net)?.to_vec()))
            }
            s => Err(http_err("la lecture", s)),
        }
    }

    fn write(&self, path: &str, data: &[u8]) -> Result<()> {
        check_rel(path)?;
        let put = || self.req("PUT", &self.url(path)).body(data.to_vec()).send().map_err(net);
        let mut res = put()?;
        if matches!(res.status().as_u16(), 404 | 409) {
            self.mkcol_parents(path)?;
            res = put()?;
        }
        if !res.status().is_success() {
            return Err(http_err("l'envoi", res.status().as_u16()));
        }
        Ok(())
    }

    fn list(&self, dir: &str) -> Result<Vec<String>> {
        check_rel(dir)?;
        let url = format!("{}/", self.url(dir));
        let body = r#"<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>"#;
        let res = self
            .req("PROPFIND", &url)
            .header("Depth", "1")
            .header("Content-Type", "application/xml")
            .body(body)
            .send()
            .map_err(net)?;
        match res.status().as_u16() {
            404 => return Ok(Vec::new()),
            s if !res.status().is_success() => return Err(http_err("la liste", s)),
            _ => {}
        }
        let xml = res.text().map_err(net)?;
        let own = url_path(&url);
        let mut out: Vec<String> = hrefs(&xml)
            .into_iter()
            .map(|h| crate::util::percent_decode(&url_path(&h)))
            .filter(|p| p.trim_end_matches('/') != crate::util::percent_decode(&own).trim_end_matches('/'))
            .filter_map(|p| p.trim_end_matches('/').rsplit('/').next().map(str::to_string))
            .filter(|n| !n.is_empty() && !n.starts_with('.'))
            .collect();
        out.sort();
        out.dedup();
        Ok(out)
    }
}

/// Partie chemin d'une URL (ou le href tel quel s'il est déjà relatif).
fn url_path(u: &str) -> String {
    match u.find("://") {
        Some(i) => match u[i + 3..].find('/') {
            Some(j) => u[i + 3 + j..].to_string(),
            None => "/".into(),
        },
        None => u.to_string(),
    }
}

/// Extrait le contenu des éléments `href` d'une réponse multistatus, quel que soit le préfixe.
pub fn hrefs(xml: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = xml;
    while let Some(start) = rest.find('<') {
        rest = &rest[start + 1..];
        let Some(end) = rest.find('>') else { break };
        let tag = &rest[..end];
        let name = tag.split_whitespace().next().unwrap_or("");
        let local = name.rsplit(':').next().unwrap_or("");
        if !name.starts_with('/') && local.eq_ignore_ascii_case("href") && !tag.ends_with('/') {
            let after = &rest[end + 1..];
            if let Some(close) = after.find('<') {
                out.push(xml_unescape(after[..close].trim()));
            }
        }
        rest = &rest[end + 1..];
    }
    out
}

fn xml_unescape(s: &str) -> String {
    s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_multistatus_hrefs() {
        let xml = r#"<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
          <d:response><d:href>/dav/carnet-sync/</d:href></d:response>
          <d:response><D:href>/dav/carnet-sync/a%20b/</D:href></d:response>
          <response><href>http://h/dav/carnet-sync/x&amp;y.cjl</href></response>
        </d:multistatus>"#;
        assert_eq!(hrefs(xml), vec!["/dav/carnet-sync/", "/dav/carnet-sync/a%20b/", "http://h/dav/carnet-sync/x&y.cjl"]);
        assert_eq!(url_path("https://h:8080/a/b"), "/a/b");
        assert_eq!(encode_segment("a b"), "a%20b");
    }

    #[test]
    fn folder_transport_roundtrip() {
        let dir = tempfile::TempDir::new().unwrap();
        let t = FolderTransport::new(dir.path().to_path_buf()).unwrap();
        assert_eq!(t.read("a/b.txt").unwrap(), None);
        t.write("a/b.txt", b"x").unwrap();
        assert_eq!(t.read("a/b.txt").unwrap().unwrap(), b"x");
        assert_eq!(t.list("a").unwrap(), vec!["b.txt"]);
        assert!(t.list("zz").unwrap().is_empty());
        assert!(t.read("../x").is_err());
    }
}
