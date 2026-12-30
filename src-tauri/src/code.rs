//! Dossiers de code : une page qui contient des fichiers (HTML, CSS, JavaScript…) et leur aperçu.
//!
//! Contenu : `{ "files": [{ "path": "css/style.css", "content": "…", "base64"?: true }], "folders"?: ["img"] }`.
//! `base64` marque une image ou une police ajoutée au dossier ; `folders` ne garde que les dossiers vides.
//!
//! L'aperçu est servi par `carnet://localhost/code/<page>/<chemin>`. Le code peut venir de l'IA ou
//! d'internet : il tourne dans une origine opaque (`sandbox`), sans accès à Carnet, au reste du
//! coffre, ni aux ressources d'internet.

use crate::error::{AppError, Result};
use crate::files::mime_for_ext;
use crate::markdown::safe_relative;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

pub const INDEX: &str = "index.html";

/// Un nouveau dossier : une page qui marche déjà, avec son style et son script.
pub fn starter() -> Value {
    json!({ "files": [
        { "path": INDEX, "content": "<!doctype html>\n<html lang=\"fr\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <title>Ma page</title>\n  <link rel=\"stylesheet\" href=\"style.css\">\n</head>\n<body>\n  <main>\n    <h1>Bonjour !</h1>\n    <button id=\"compteur\">0 clic</button>\n  </main>\n  <script src=\"script.js\"></script>\n</body>\n</html>\n" },
        { "path": "style.css", "content": "body {\n  margin: 0;\n  font-family: system-ui, sans-serif;\n  color: #2b2a28;\n  background: #fbfaf7;\n}\n\nmain {\n  max-width: 640px;\n  margin: 48px auto;\n  padding: 0 24px;\n}\n\nbutton {\n  padding: 8px 16px;\n  border: 0;\n  border-radius: 8px;\n  font: inherit;\n  color: white;\n  background: #b0522d;\n  cursor: pointer;\n}\n" },
        { "path": "script.js", "content": "const bouton = document.querySelector(\"#compteur\");\nlet clics = 0;\n\nbouton.addEventListener(\"click\", () => {\n  clics++;\n  bouton.textContent = `${clics} clic${clics > 1 ? \"s\" : \"\"}`;\n});\n" },
    ] })
}

struct File<'a> {
    path: &'a str,
    content: &'a str,
    base64: bool,
}

fn files(doc: &Value) -> impl Iterator<Item = File<'_>> {
    doc.get("files").and_then(Value::as_array).into_iter().flatten().filter_map(|f| {
        Some(File { path: f.get("path")?.as_str()?, content: f.get("content")?.as_str()?, base64: f.get("base64").and_then(Value::as_bool).unwrap_or(false) })
    })
}

fn folders(doc: &Value) -> impl Iterator<Item = &str> {
    doc.get("folders").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str)
}

/// Arborescence sans les contenus, pour la barre latérale.
#[derive(Debug, Serialize)]
pub struct Paths {
    pub files: Vec<String>,
    pub folders: Vec<String>,
}

pub fn paths(doc: &Value) -> Paths {
    Paths { files: files(doc).map(|f| f.path.to_string()).collect(), folders: folders(doc).map(Into::into).collect() }
}

/// Chemin relatif simple, écrit de la même façon sur tous les systèmes.
pub(crate) fn is_path(p: &str) -> bool {
    p.len() <= 240
        && p.split('/').all(|s| {
            !s.is_empty() && !s.ends_with(['.', ' ']) && !s.starts_with(' ') && !s.chars().any(|c| matches!(c, '\\' | '<' | '>' | ':' | '"' | '|' | '?' | '*') || c.is_control())
        })
}

/// Chaque fichier a un chemin valable, unique sans tenir compte des majuscules (Windows), et un contenu.
pub fn is_valid(doc: &Value) -> bool {
    let Some(list) = doc.get("files").and_then(Value::as_array) else { return false };
    let mut seen = HashSet::new();
    let ok = files(doc).filter(|f| is_path(f.path) && seen.insert(f.path.to_lowercase())).count();
    let empty_ok = match doc.get("folders") {
        None => true,
        Some(Value::Array(a)) => a.iter().all(|d| d.as_str().is_some_and(is_path)),
        Some(_) => false,
    };
    ok == list.len() && empty_ok
}

/// Texte pour la recherche : noms et contenus, sans les fichiers binaires.
pub fn text(doc: &Value) -> String {
    files(doc).map(|f| if f.base64 { f.path.to_string() } else { format!("{}\n{}", f.path, f.content.trim_end()) }).collect::<Vec<_>>().join("\n\n")
}

/// Fichiers pour l'IA, une ligne de code par élément, numérotée dans son fichier.
pub fn numbered(doc: &Value) -> Vec<String> {
    let mut out = Vec::new();
    for f in files(doc) {
        if f.base64 {
            out.push(format!("=== {} (fichier binaire, non transmis)", f.path));
            continue;
        }
        // Mots de passe et clés d'un projet : jamais envoyés.
        if is_secret(f.path) {
            out.push(format!("=== {} (fichier de secrets, non transmis)", f.path));
            continue;
        }
        out.push(format!("=== {} ({} lignes)", f.path, f.content.lines().count()));
        out.extend(f.content.lines().enumerate().map(|(i, l)| format!("{}| {l}", i + 1)));
    }
    if out.is_empty() {
        out.push("(dossier vide)".into());
    }
    out
}

/// `.env`, `.env.local`, clés privées…
fn is_secret(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path).to_ascii_lowercase();
    name == ".env" || (name.starts_with(".env.") && !name.ends_with(".example")) || name.ends_with(".pem") || name.ends_with(".key") || name.starts_with("id_rsa")
}

fn bytes(f: &File) -> Result<Vec<u8>> {
    if !f.base64 {
        return Ok(f.content.as_bytes().to_vec());
    }
    STANDARD.decode(f.content).map_err(|_| AppError::Invalid(format!("Fichier illisible : {}", f.path)))
}

// ---------- Export ----------

#[derive(Debug, Serialize)]
pub struct Exported {
    pub folder: String,
    pub files: usize,
}

/// Écrit les fichiers dans `dir/name`. Sauf `replace`, un dossier du même nom n'est jamais touché :
/// l'export va dans « name (2) ».
pub fn export(doc: &Value, dir: &Path, name: &str, replace: bool) -> Result<Exported> {
    let rel = safe_relative(name).ok_or_else(|| AppError::Invalid(format!("Chemin invalide : {name}")))?;
    let mut root = dir.join(&rel);
    let mut n = 2;
    while !replace && root.exists() {
        root = dir.join(format!("{} ({n})", rel.display()));
        n += 1;
    }
    let mut written = 0;
    for f in files(doc) {
        let path: PathBuf = root.join(safe_relative(f.path).ok_or_else(|| AppError::Invalid(format!("Chemin invalide : {}", f.path)))?);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&path, bytes(&f)?)?;
        written += 1;
    }
    for d in folders(doc) {
        if let Some(rel) = safe_relative(d) {
            fs::create_dir_all(root.join(rel))?;
        }
    }
    Ok(Exported { folder: root.to_string_lossy().into_owned(), files: written })
}

/// Copies faites pour le navigateur. Elles sont en clair : effacées au démarrage, à la fermeture,
/// et dès qu'une page est verrouillée ou supprimée pour de bon.
fn browser_dir() -> PathBuf {
    std::env::temp_dir().join("carnet-apercu")
}

pub fn clear_browser_copies() {
    let _ = fs::remove_dir_all(browser_dir());
}

/// Dossier lisible par cet utilisateur seulement (le répertoire temporaire est partagé sous Linux).
fn create_private_dir(dir: &Path) -> Result<()> {
    let mut b = fs::DirBuilder::new();
    b.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut b, 0o700);
    Ok(b.create(dir)?)
}

/// Copie du dossier pour le navigateur du système, refaite à chaque fois. Renvoie la page à ouvrir.
pub fn export_for_browser(doc: &Value, page_id: &str, path: &str) -> Result<PathBuf> {
    if !page_id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') || page_id.is_empty() {
        return Err(AppError::Invalid("Page inconnue".into()));
    }
    let f = files(doc).find(|f| f.path == path).ok_or_else(|| AppError::NotFound(path.into()))?;
    let dir = browser_dir();
    let _ = fs::remove_dir_all(dir.join(page_id));
    create_private_dir(&dir)?;
    let out = export(doc, &dir, page_id, true)?;
    Ok(PathBuf::from(out.folder).join(safe_relative(f.path).ok_or_else(|| AppError::NotFound(path.into()))?))
}

// ---------- Aperçu ----------

/// Ajouté au début de chaque page HTML, sur la première ligne pour ne pas décaler les numéros :
/// envoie les erreurs et la console à Carnet, exécute ce qui est tapé dans la console, et remplace
/// `localStorage` (interdit dans une origine opaque) par une mémoire qui dure le temps de l'aperçu.
const PRELUDE: &str = r#"<script>(()=>{const store=()=>{const m=new Map;return{getItem:k=>m.get(k+"")??null,setItem:(k,v)=>void m.set(k+"",v+""),removeItem:k=>void m.delete(k+""),clear:()=>m.clear(),key:i=>[...m.keys()][i]??null,get length(){return m.size}}};for(const n of["localStorage","sessionStorage"])try{window[n]}catch{Object.defineProperty(window,n,{value:store()})}const host=parent;let sent=0;setInterval(()=>sent=0,1000);const send=(kind,text,file,line)=>{if(kind=="error"||kind=="result"||sent++<100)host.postMessage({carnetPreview:{kind,text:String(text).slice(0,4000),file:String(file??""),line:line||0}},"*")};const show=v=>{if(typeof v=="string")return v;if(v instanceof Error)return String(v);if(v instanceof Node)return v.outerHTML?.slice(0,400)??v.nodeName;if(typeof v=="function")return"ƒ "+(v.name||"anonyme");try{return JSON.stringify(v,(k,x)=>typeof x=="bigint"?x+"n":typeof x=="function"?"ƒ "+x.name:x instanceof Node?"<"+x.nodeName.toLowerCase()+">":x)??String(v)}catch{return String(v)}};for(const k of["log","info","debug","warn","error"]){const own=console[k].bind(console);console[k]=(...a)=>{own(...a);send(k=="warn"?"warn":k=="error"?"logged":"log",a.map(show).join(" "))}}addEventListener("error",e=>{if(e.message)send("error",e.message,e.filename,e.lineno)});addEventListener("unhandledrejection",e=>send("error",e.reason?.message??e.reason));addEventListener("securitypolicyviolation",e=>send("blocked",e.blockedURI));addEventListener("message",async e=>{if(e.source!==host||typeof e.data?.carnetEval!="string")return;try{send("result",show(await(0,eval)(e.data.carnetEval)))}catch(x){send("error",x?.message??x)}})})()</script>"#;

pub struct Served {
    pub mime: &'static str,
    pub csp: String,
    pub body: Vec<u8>,
}

fn mime(path: &str) -> &'static str {
    match path.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).as_deref() {
        Some("html" | "htm") => "text/html; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("js" | "mjs") => "text/javascript; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("csv" | "txt" | "md") => "text/plain; charset=utf-8",
        Some("xml") => "application/xml; charset=utf-8",
        Some("wasm") => "application/wasm",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("ttf") => "font/ttf",
        Some("mp3") => "audio/mpeg",
        Some("mp4") => "video/mp4",
        Some(e) => mime_for_ext(e),
        None => "text/plain; charset=utf-8",
    }
}

/// Un fichier du dossier, prêt pour l'aperçu. `path` vide ou terminé par `/` : son `index.html`.
pub fn serve(doc: &Value, page_id: &str, path: &str) -> Option<Served> {
    let wanted = if path.is_empty() || path.ends_with('/') { format!("{path}{INDEX}") } else { path.to_string() };
    let f = files(doc).find(|f| f.path == wanted)?;
    Some(served(page_id, f.path, bytes(&f).ok()?))
}

/// Le même, lu dans un dossier de l'ordinateur.
pub fn serve_linked(root: &Path, page_id: &str, path: &str) -> Option<Served> {
    let wanted = if path.is_empty() || path.ends_with('/') { format!("{path}{INDEX}") } else { path.to_string() };
    let body = fs::read(crate::code_link::file(root, &wanted)?).ok()?;
    Some(served(page_id, &wanted, body))
}

fn served(page_id: &str, path: &str, mut body: Vec<u8>) -> Served {
    let mime = mime(path);
    if mime.starts_with("text/html") {
        body = with_prelude(&String::from_utf8_lossy(&body)).into_bytes();
    }
    // Seuls les fichiers de ce dossier : ni le reste du coffre, ni internet.
    let own = format!("carnet://localhost/code/{page_id}/ http://carnet.localhost/code/{page_id}/");
    let csp = format!(
        "sandbox allow-scripts allow-forms allow-modals; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: {own}; style-src 'unsafe-inline' {own}; \
         img-src data: blob: {own}; media-src data: blob: {own}; font-src data: {own}; connect-src data: blob: {own}; worker-src blob:; form-action 'none'; base-uri 'none'"
    );
    Served { mime, csp, body }
}

fn with_prelude(html: &str) -> String {
    // Après `<!doctype …>` : avant, la page passerait en mode de compatibilité.
    let start = html.len() - html.trim_start_matches(['\u{feff}', ' ', '\t', '\r', '\n']).len();
    let at = match html[start..].get(..9) {
        Some(d) if d.eq_ignore_ascii_case("<!doctype") => html[start..].find('>').map_or(start, |i| start + i + 1),
        _ => start,
    };
    // `crossorigin` : sans lui, une erreur dans un script du dossier arrive sans message ni ligne.
    format!("{}{PRELUDE}{}", &html[..at], html[at..].replace("<script ", "<script crossorigin "))
}
