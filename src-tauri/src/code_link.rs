//! Dossier de code relié à un vrai dossier de l'ordinateur : Carnet y lit et y écrit directement,
//! sans copie dans le coffre.
//!
//! - L'emplacement est gardé dans la configuration de cet ordinateur, jamais dans le coffre : un coffre
//!   reçu de quelqu'un ne peut pas faire lire ou écrire un dossier que l'utilisateur n'a pas choisi.
//! - Rien n'est touché hors du dossier, et les liens symboliques ne sont pas suivis.
//! - Seul un fichier changé dans Carnet est écrit. S'il a aussi changé ailleurs, la version de Carnet
//!   va dans une copie à côté : aucune des deux n'est perdue.
//! - Un fichier supprimé va dans la corbeille du système.

use crate::error::{AppError, Result};
use crate::markdown::safe_relative;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// Ce qu'un projet contient sans qu'on veuille le voir ni le lire.
const SKIPPED: &[&str] = &["node_modules", ".git", ".svn", ".hg", "__pycache__", ".venv", "venv", "target", ".next", ".nuxt", ".cache", ".idea", ".vs", ".ds_store", "thumbs.db", "desktop.ini"];
const MAX_FILES: usize = 2000;
const MAX_FILE: u64 = 2 * 1024 * 1024;
/// Le dossier voyage en entier vers l'interface à chaque modification : il doit rester léger.
const MAX_TOTAL: u64 = 12 * 1024 * 1024;
const MAX_DEPTH: usize = 24;

type Hash = [u8; 32];
fn hash(bytes: &[u8]) -> Hash {
    Sha256::digest(bytes).into()
}

/// Un fichier tel que l'interface l'a reçu, ou tel que Carnet vient de l'écrire.
#[derive(Debug, Clone, PartialEq)]
struct Seen {
    /// Contenu vu par l'interface, puis octets du disque : ils diffèrent si les fins de ligne ont été gardées.
    shown: Hash,
    disk: Hash,
    crlf: bool,
    time: Option<SystemTime>,
    len: u64,
}

#[derive(Debug, Clone, Default)]
struct Snapshot {
    files: HashMap<String, Seen>,
    folders: BTreeSet<String>,
}

/// Dossier relié, le temps que Carnet est ouvert.
pub struct Link {
    root: PathBuf,
    seen: Snapshot,
    /// Lu par [`Link::check`], pris en compte quand l'interface l'a affiché.
    pending: Option<Snapshot>,
    notices: Vec<String>,
}

/// Contenu d'une page reliée, avec de quoi l'expliquer dans l'interface.
#[derive(Debug, Serialize)]
pub struct Checked {
    /// Nouveau contenu, si un autre programme a changé le dossier.
    pub doc: Option<Value>,
    pub notices: Vec<String>,
}

/// Emplacement tel qu'on l'écrit d'habitude : sans le préfixe `\\?\` de Windows.
pub fn display(root: &Path) -> String {
    let s = root.to_string_lossy();
    match s.strip_prefix(r"\\?\UNC\") {
        Some(rest) => format!(r"\\{rest}"),
        None => s.strip_prefix(r"\\?\").unwrap_or(&s).to_string(),
    }
}

/// Dossier qu'on peut relier : il existe, et ce n'est pas un disque entier ni le dossier personnel.
pub fn check_root(path: &Path) -> Result<PathBuf> {
    let root = fs::canonicalize(path).map_err(|_| AppError::NotFound(format!("dossier {}", path.display())))?;
    if !root.is_dir() {
        return Err(AppError::Invalid("Choisis un dossier".into()));
    }
    let home = dirs_home().and_then(|h| fs::canonicalize(h).ok());
    if root.parent().is_none() || home.is_some_and(|h| h == root || h.starts_with(&root)) {
        return Err(AppError::Invalid("Choisis le dossier d'un projet, pas un disque ni ton dossier personnel".into()));
    }
    Ok(root)
}

fn dirs_home() -> Option<PathBuf> {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from)
}

/// Contenu montré quand le dossier n'est pas là : clé USB retirée, autre ordinateur, dossier déplacé.
pub fn missing(name: &str) -> Value {
    json!({ "files": [], "link": name, "missing": true })
}

struct Scan {
    doc: Value,
    seen: Snapshot,
}

fn scan(root: &Path) -> Result<Scan> {
    let mut files = vec![];
    let mut seen = Snapshot::default();
    let (mut total, mut hidden) = (0u64, 0usize);
    let mut lower = BTreeSet::new();
    let mut stack = vec![(root.to_path_buf(), String::new(), 0usize)];
    while let Some((dir, prefix, depth)) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else {
            hidden += 1;
            continue;
        };
        let mut entries: Vec<_> = entries.flatten().collect();
        entries.sort_by_key(|e| e.file_name());
        let mut empty = true;
        for e in entries {
            let (Ok(kind), Some(name)) = (e.file_type(), e.file_name().to_str().map(String::from)) else { continue };
            if kind.is_symlink() || SKIPPED.contains(&name.to_lowercase().as_str()) {
                empty = false;
                continue;
            }
            let path = if prefix.is_empty() { name } else { format!("{prefix}/{name}") };
            if kind.is_dir() {
                empty = false;
                if depth < MAX_DEPTH && crate::code::is_path(&path) {
                    stack.push((e.path(), path, depth + 1));
                } else {
                    hidden += 1;
                }
                continue;
            }
            empty = false;
            let Ok(meta) = e.metadata() else { continue };
            if !crate::code::is_path(&path) || meta.len() > MAX_FILE || total + meta.len() > MAX_TOTAL || files.len() >= MAX_FILES || !lower.insert(path.to_lowercase()) {
                hidden += 1;
                continue;
            }
            let Ok(bytes) = fs::read(e.path()) else {
                hidden += 1;
                continue;
            };
            total += bytes.len() as u64;
            let disk = hash(&bytes);
            let (content, binary) = match String::from_utf8(bytes) {
                Ok(s) if !s.contains('\0') => (s, false),
                Ok(s) => (STANDARD.encode(s), true),
                Err(e) => (STANDARD.encode(e.as_bytes()), true),
            };
            // L'éditeur travaille avec « \n » : les fins de ligne de Windows sont remises à l'écriture.
            let crlf = !binary && content.contains("\r\n");
            let content = if crlf { content.replace("\r\n", "\n") } else { content };
            seen.files.insert(path.clone(), Seen { shown: hash(content.as_bytes()), disk, crlf, time: meta.modified().ok(), len: meta.len() });
            files.push(if binary { json!({ "path": path, "content": content, "base64": true }) } else { json!({ "path": path, "content": content }) });
        }
        if empty && !prefix.is_empty() {
            seen.folders.insert(prefix);
        }
    }
    files.sort_by(|a, b| a["path"].as_str().cmp(&b["path"].as_str()));
    let doc = json!({ "files": files, "folders": seen.folders, "link": display(root), "hidden": hidden });
    Ok(Scan { doc, seen })
}

/// `root/path`, sans jamais passer par un lien symbolique qui mènerait ailleurs.
fn inside(root: &Path, path: &str) -> Result<PathBuf> {
    let bad = || AppError::Invalid(format!("Chemin invalide : {path}"));
    if !crate::code::is_path(path) || path.split('/').any(|p| p == "..") {
        return Err(bad());
    }
    let rel = safe_relative(path).ok_or_else(bad)?;
    let mut at = root.to_path_buf();
    for part in rel.components() {
        at.push(part);
        if fs::symlink_metadata(&at).is_ok_and(|m| m.file_type().is_symlink()) {
            return Err(bad());
        }
    }
    Ok(at)
}

/// Un fichier du dossier, pour l'aperçu et le navigateur.
pub fn file(root: &Path, path: &str) -> Option<PathBuf> {
    inside(root, path).ok().filter(|p| p.is_file())
}

fn parents(path: &str) -> impl Iterator<Item = &str> {
    path.match_indices('/').map(|(i, _)| &path[..i])
}

/// Met un fichier à la corbeille du système.
pub fn to_trash(path: &Path) -> Result<()> {
    trash::delete(path).map_err(|e| AppError::Invalid(format!("Impossible de mettre « {} » à la corbeille : {e}", path.display())))
}

impl Link {
    pub fn open(root: PathBuf) -> Link {
        Link { root, seen: Snapshot::default(), pending: None, notices: vec![] }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Lit le dossier : ce que l'interface reçoit devient la référence.
    pub fn read(&mut self) -> Result<Value> {
        let s = scan(&self.root)?;
        (self.seen, self.pending) = (s.seen, None);
        Ok(s.doc)
    }

    /// Le dossier a-t-il changé sans Carnet ? La référence ne bouge pas avant [`Link::adopt`].
    pub fn check(&mut self) -> Result<Checked> {
        let notices = std::mem::take(&mut self.notices);
        if !self.root.is_dir() || !self.stale() {
            return Ok(Checked { doc: None, notices });
        }
        let s = scan(&self.root)?;
        let same = s.seen.folders == self.seen.folders && s.seen.files.len() == self.seen.files.len() && s.seen.files.iter().all(|(p, f)| self.seen.files.get(p).is_some_and(|o| o.disk == f.disk));
        if same {
            // Seulement retouché (date) : rien à montrer.
            self.seen = s.seen;
            return Ok(Checked { doc: None, notices });
        }
        self.pending = Some(s.seen);
        Ok(Checked { doc: Some(s.doc), notices })
    }

    pub fn adopt(&mut self) {
        if let Some(p) = self.pending.take() {
            self.seen = p;
        }
    }

    /// Comparaison rapide, sur les dates et les tailles.
    fn stale(&self) -> bool {
        let (mut files, mut folders) = (0, 0);
        let mut stack = vec![(self.root.clone(), String::new(), 0usize)];
        while let Some((dir, prefix, depth)) = stack.pop() {
            let mut empty = true;
            for e in fs::read_dir(&dir).into_iter().flatten().flatten() {
                empty = false;
                let (Ok(kind), Some(name)) = (e.file_type(), e.file_name().to_str().map(String::from)) else { continue };
                if kind.is_symlink() || SKIPPED.contains(&name.to_lowercase().as_str()) {
                    continue;
                }
                let path = if prefix.is_empty() { name } else { format!("{prefix}/{name}") };
                if kind.is_dir() {
                    if depth < MAX_DEPTH && crate::code::is_path(&path) {
                        stack.push((e.path(), path, depth + 1));
                    }
                    continue;
                }
                let Ok(meta) = e.metadata() else { continue };
                match self.seen.files.get(&path) {
                    Some(s) if s.len == meta.len() && s.time == meta.modified().ok() => files += 1,
                    Some(_) => return true,
                    // Laissé de côté par `scan` : trop gros, ou au-delà des limites.
                    None if meta.len() > MAX_FILE || self.seen.files.len() >= MAX_FILES || !crate::code::is_path(&path) => {}
                    None => return true,
                }
            }
            if empty && !prefix.is_empty() {
                if !self.seen.folders.contains(&prefix) {
                    return true;
                }
                folders += 1;
            }
        }
        files != self.seen.files.len() || folders != self.seen.folders.len()
    }

    /// Reporte sur le disque ce qui a changé dans l'interface depuis la dernière lecture.
    pub fn write(&mut self, doc: &Value, trash: &dyn Fn(&Path) -> Result<()>) -> Result<()> {
        if !self.root.is_dir() {
            return Err(AppError::NotFound(format!("dossier {}", display(&self.root))));
        }
        if !crate::code::is_valid(doc) {
            return Err(AppError::Invalid("Contenu du dossier de code invalide".into()));
        }
        let now: Vec<(&str, &str, bool)> = doc["files"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|f| Some((f["path"].as_str()?, f["content"].as_str()?, f["base64"].as_bool().unwrap_or(false))))
            .collect();
        let kept: BTreeSet<&str> = now.iter().map(|f| f.0).collect();
        let mut gone: Vec<String> = self.seen.files.keys().filter(|p| !kept.contains(p.as_str())).cloned().collect();
        gone.sort();
        // Dossiers qui pourraient se retrouver vides.
        let mut folders: BTreeSet<String> = self.seen.folders.clone();

        // Renommages d'abord : le fichier garde son histoire, et la corbeille reste propre.
        for (path, content, _) in &now {
            if self.seen.files.contains_key(*path) {
                continue;
            }
            let h = hash(content.as_bytes());
            let found = gone.iter().position(|g| g.to_lowercase() == path.to_lowercase()).or_else(|| gone.iter().position(|g| self.seen.files[g].shown == h));
            let Some(i) = found else { continue };
            let from = gone[i].clone();
            let (old, new) = (inside(&self.root, &from)?, inside(&self.root, path)?);
            let same_place = from.to_lowercase() == path.to_lowercase();
            if (new.exists() && !same_place) || !self.untouched(&old, &from) {
                continue;
            }
            if let Some(p) = new.parent() {
                fs::create_dir_all(p)?;
            }
            fs::rename(&old, &new)?;
            if let Some(s) = self.seen.files.remove(&from) {
                self.seen.files.insert(path.to_string(), s);
            }
            folders.extend(parents(&from).map(String::from));
            gone.remove(i);
        }

        for (path, content, binary) in &now {
            let shown = hash(content.as_bytes());
            let known = self.seen.files.get(*path);
            if known.is_some_and(|s| s.shown == shown) {
                continue;
            }
            let crlf = known.is_some_and(|s| s.crlf) && !content.contains("\r\n");
            let bytes = if *binary {
                STANDARD.decode(content).map_err(|_| AppError::Invalid(format!("Fichier illisible : {path}")))?
            } else if crlf {
                content.replace('\n', "\r\n").into_bytes()
            } else {
                content.as_bytes().to_vec()
            };
            let to = inside(&self.root, path)?;
            let disk = fs::read(&to).ok().map(|b| hash(&b));
            // Changé, créé ou supprimé par un autre programme entre-temps.
            let elsewhere = disk != known.map(|s| s.disk) && disk != Some(hash(&bytes)) && disk.is_some();
            if elsewhere {
                let copy = self.beside(path);
                let at = inside(&self.root, &copy)?;
                fs::write(at, &bytes)?;
                self.notices.push(format!("« {path} » a aussi été modifié par un autre programme : ta version est dans « {copy} »."));
                // Le contenu du disque reviendra à la prochaine vérification.
                self.seen.files.remove(*path);
                continue;
            }
            if let Some(p) = to.parent() {
                fs::create_dir_all(p)?;
            }
            fs::write(&to, &bytes)?;
            let meta = fs::metadata(&to)?;
            self.seen.files.insert(path.to_string(), Seen { shown, disk: hash(&bytes), crlf: crlf || (!binary && content.contains("\r\n")), time: meta.modified().ok(), len: meta.len() });
        }

        for path in &gone {
            let at = inside(&self.root, path)?;
            folders.extend(parents(path).map(String::from));
            if at.exists() {
                if !self.untouched(&at, path) {
                    self.notices.push(format!("« {path} » a été modifié par un autre programme : il n'a pas été supprimé."));
                    self.seen.files.remove(path);
                    continue;
                }
                if let Err(e) = trash(&at) {
                    self.notices.push(e.to_string());
                    self.seen.files.remove(path);
                    continue;
                }
            }
            self.seen.files.remove(path);
        }

        // Dossiers vides : ceux qu'on vient de créer, puis ceux que plus rien ne retient.
        let wanted: BTreeSet<String> = doc["folders"].as_array().into_iter().flatten().filter_map(|d| d.as_str().map(String::from)).collect();
        for d in &wanted {
            fs::create_dir_all(inside(&self.root, d)?)?;
        }
        let used = |d: &str| wanted.iter().any(|w| w == d || w.starts_with(&format!("{d}/"))) || now.iter().any(|(p, ..)| p.starts_with(&format!("{d}/")));
        for d in folders.iter().rev().filter(|d| !used(d)) {
            // Ne retire qu'un dossier vraiment vide : ce que Carnet ne montre pas reste en place.
            let _ = fs::remove_dir(inside(&self.root, d)?);
        }
        self.seen.folders = wanted;
        Ok(())
    }

    /// Le fichier du disque est encore celui que l'interface a reçu.
    fn untouched(&self, at: &Path, path: &str) -> bool {
        fs::read(at).is_ok_and(|b| self.seen.files.get(path).is_some_and(|s| s.disk == hash(&b)))
    }

    /// Nom libre à côté de `path` : « style (Carnet).css ».
    fn beside(&self, path: &str) -> String {
        let cut = path.rfind('/').map_or(0, |i| i + 1);
        let dot = path[cut..].rfind('.').filter(|i| *i > 0).map_or(path.len(), |i| cut + i);
        let (stem, ext) = path.split_at(dot);
        (1..)
            .map(|n| if n == 1 { format!("{stem} (Carnet){ext}") } else { format!("{stem} (Carnet {n}){ext}") })
            .find(|p| inside(&self.root, p).is_ok_and(|a| !a.exists()))
            .unwrap_or_else(|| path.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// Corbeille d'essai : efface, et retient les noms.
    fn bin(log: &RefCell<Vec<String>>) -> impl Fn(&Path) -> Result<()> + '_ {
        |p| {
            log.borrow_mut().push(p.file_name().unwrap().to_string_lossy().into());
            Ok(fs::remove_file(p)?)
        }
    }

    fn project() -> (tempfile::TempDir, Link) {
        let d = tempfile::TempDir::new().unwrap();
        let root = d.path().join("site");
        fs::create_dir_all(root.join("css")).unwrap();
        fs::create_dir_all(root.join("vide")).unwrap();
        fs::create_dir_all(root.join("node_modules/x")).unwrap();
        fs::write(root.join("index.html"), "<h1>a</h1>\r\n<p>b</p>\r\n").unwrap();
        fs::write(root.join("css/style.css"), "body {}\n").unwrap();
        fs::write(root.join("logo.png"), [0x89, 0x50, 0, 0xff]).unwrap();
        fs::write(root.join("node_modules/x/i.js"), "x").unwrap();
        let link = Link::open(check_root(&root).unwrap());
        (d, link)
    }
    fn names(doc: &Value) -> Vec<String> {
        doc["files"].as_array().unwrap().iter().map(|f| f["path"].as_str().unwrap().into()).collect()
    }
    fn edit(doc: &Value, path: &str, content: &str) -> Value {
        let mut d = doc.clone();
        let list = d["files"].as_array_mut().unwrap();
        match list.iter_mut().find(|f| f["path"] == path) {
            Some(f) => f["content"] = json!(content),
            None => list.push(json!({ "path": path, "content": content })),
        }
        d
    }
    fn without(doc: &Value, path: &str) -> Value {
        let mut d = doc.clone();
        d["files"].as_array_mut().unwrap().retain(|f| f["path"] != path);
        d
    }

    #[test]
    fn reads_the_folder_and_writes_only_what_changed() {
        let (_d, mut link) = project();
        let root = link.root().to_path_buf();
        let log = RefCell::default();
        let doc = link.read().unwrap();
        assert_eq!(names(&doc), ["css/style.css", "index.html", "logo.png"]);
        assert_eq!(doc["folders"], json!(["vide"]));
        assert_eq!(doc["files"][1]["content"], "<h1>a</h1>\n<p>b</p>\n");
        assert_eq!(doc["files"][2]["base64"], true);
        // Enregistrer sans rien changer ne touche aucun fichier.
        let before = fs::metadata(root.join("index.html")).unwrap().modified().unwrap();
        link.write(&doc, &bin(&log)).unwrap();
        assert_eq!(fs::metadata(root.join("index.html")).unwrap().modified().unwrap(), before);
        assert!(link.check().unwrap().doc.is_none());
        // Les fins de ligne de Windows sont gardées.
        let next = edit(&edit(&doc, "index.html", "<h1>A</h1>\n<p>b</p>\n"), "js/app.js", "1\n");
        link.write(&next, &bin(&log)).unwrap();
        assert_eq!(fs::read_to_string(root.join("index.html")).unwrap(), "<h1>A</h1>\r\n<p>b</p>\r\n");
        assert_eq!(fs::read_to_string(root.join("js/app.js")).unwrap(), "1\n");
        assert!(root.join("node_modules/x/i.js").exists() && root.join("vide").is_dir());
        assert!(log.borrow().is_empty());
        assert!(link.check().unwrap().doc.is_none(), "ses propres écritures ne sont pas prises pour celles d'un autre");
    }

    #[test]
    fn renames_and_deletes_go_through_the_trash_only_when_needed() {
        let (_d, mut link) = project();
        let root = link.root().to_path_buf();
        let log = RefCell::default();
        let doc = link.read().unwrap();
        let mut moved = without(&doc, "css/style.css");
        moved["files"].as_array_mut().unwrap().push(json!({ "path": "styles/Main.css", "content": "body {}\n" }));
        link.write(&moved, &bin(&log)).unwrap();
        assert!(root.join("styles/Main.css").exists() && !root.join("css").exists(), "l'ancien dossier, vide, part");
        // Seule la casse change : sous Windows, c'est le même fichier.
        let mut cased = without(&moved, "styles/Main.css");
        cased["files"].as_array_mut().unwrap().push(json!({ "path": "styles/main.css", "content": "body {}\n" }));
        link.write(&cased, &bin(&log)).unwrap();
        assert_eq!(fs::read_dir(root.join("styles")).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect::<Vec<_>>(), ["main.css"]);
        assert!(log.borrow().is_empty());
        link.write(&without(&cased, "logo.png"), &bin(&log)).unwrap();
        assert_eq!(*log.borrow(), ["logo.png"]);
        assert!(!root.join("logo.png").exists());
        assert!(link.check().unwrap().doc.is_none());
    }

    #[test]
    fn a_change_made_elsewhere_is_shown_and_never_overwritten() {
        let (_d, mut link) = project();
        let root = link.root().to_path_buf();
        let log = RefCell::default();
        let doc = link.read().unwrap();
        fs::write(root.join("css/style.css"), "body { color: red }\n").unwrap();
        // Tant que l'interface ne l'a pas affiché, sa vieille version ne compte pas comme une modification.
        let seen = link.check().unwrap().doc.unwrap();
        assert_eq!(seen["files"][0]["content"], "body { color: red }\n");
        link.write(&doc, &bin(&log)).unwrap();
        assert_eq!(fs::read_to_string(root.join("css/style.css")).unwrap(), "body { color: red }\n");
        // Modifié des deux côtés : les deux versions restent.
        link.write(&edit(&doc, "css/style.css", "body { color: blue }\n"), &bin(&log)).unwrap();
        assert_eq!(fs::read_to_string(root.join("css/style.css")).unwrap(), "body { color: red }\n");
        assert_eq!(fs::read_to_string(root.join("css/style (Carnet).css")).unwrap(), "body { color: blue }\n");
        let c = link.check().unwrap();
        assert_eq!(c.notices.len(), 1);
        let fresh = c.doc.unwrap();
        assert!(names(&fresh).contains(&"css/style (Carnet).css".to_string()));
        link.adopt();
        assert!(link.check().unwrap().doc.is_none());
        // Supprimé ici, modifié ailleurs : il reste.
        fs::write(root.join("index.html"), "nouveau").unwrap();
        link.write(&without(&fresh, "index.html"), &bin(&log)).unwrap();
        assert!(root.join("index.html").exists() && log.borrow().is_empty());
        assert!(link.check().unwrap().doc.is_some());
    }

    #[test]
    fn never_leaves_the_folder() {
        let (d, mut link) = project();
        let doc = link.read().unwrap();
        for bad in ["../dehors.txt", "css/../../dehors.txt", "C:/x.txt", "/etc/x"] {
            assert!(link.write(&edit(&doc, bad, "x"), &|_| Ok(())).is_err(), "{bad}");
        }
        assert!(!d.path().join("dehors.txt").exists());
        assert!(file(link.root(), "../site/index.html").is_none());
        assert!(file(link.root(), "css/style.css").is_some());
        assert!(check_root(Path::new(if cfg!(windows) { "C:\\" } else { "/" })).is_err());
        assert!(check_root(&dirs_home().unwrap()).is_err());
    }

    #[test]
    fn a_missing_folder_refuses_to_write() {
        let (d, mut link) = project();
        let doc = link.read().unwrap();
        fs::rename(d.path().join("site"), d.path().join("ailleurs")).unwrap();
        assert!(link.write(&edit(&doc, "a.txt", "x"), &|_| Ok(())).is_err());
        assert!(link.check().unwrap().doc.is_none());
        assert!(!d.path().join("site").exists());
    }
}
