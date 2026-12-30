//! Import / export Markdown. La conversion document ↔ Markdown est faite par l'éditeur
//! (front) ; Rust gère les fichiers : copie des images et réécriture des liens.
//!
//! Dans le Markdown échangé avec le front, une image du coffre s'écrit
//! `![alt](carnet-file:<sha256>)`.

use crate::error::{AppError, Result};
use crate::files;
use crate::vault::Vault;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

pub const SCHEME: &str = "carnet-file:";

/// Remplace chaque cible de lien d'image `![..](cible)` par `f(cible)` si `f` renvoie `Some`.
pub fn rewrite_image_targets(md: &str, mut f: impl FnMut(&str) -> Option<String>) -> String {
    let mut out = String::with_capacity(md.len());
    let mut rest = md;
    while let Some(start) = rest.find("![") {
        let after = &rest[start..];
        let Some(mid) = after.find("](") else { break };
        let target_start = start + mid + 2;
        let Some(end_rel) = rest[target_start..].find(')') else { break };
        let target_end = target_start + end_rel;
        let raw = &rest[target_start..target_end];
        // `![alt](chemin "titre")` : on ne réécrit que le chemin.
        let (path, title) = match raw.find(" \"") {
            Some(i) => (&raw[..i], &raw[i..]),
            None => (raw, ""),
        };
        let path_clean = path.trim().trim_start_matches('<').trim_end_matches('>');
        out.push_str(&rest[..target_start]);
        match f(path_clean) {
            Some(new) => {
                out.push_str(&new);
                out.push_str(title);
            }
            None => out.push_str(raw),
        }
        out.push(')');
        rest = &rest[target_end + 1..];
    }
    out.push_str(rest);
    out
}

/// Comme [`rewrite_image_targets`], pièces jointes du coffre comprises (`[contrat.pdf](carnet-file:…)`).
pub fn rewrite_vault_targets(md: &str, mut f: impl FnMut(&str) -> Option<String>) -> String {
    let md = rewrite_image_targets(md, &mut f);
    let mut out = String::with_capacity(md.len());
    let mut rest = md.as_str();
    while let Some(at) = rest.find("](carnet-file:") {
        let start = at + 2;
        let Some(len) = rest[start..].find(')') else { break };
        let target = &rest[start..start + len];
        out.push_str(&rest[..start]);
        out.push_str(&f(target).unwrap_or_else(|| target.to_string()));
        rest = &rest[start + len..];
    }
    out.push_str(rest);
    out
}

/// Écrit `markdown` dans `dest` et copie les fichiers du coffre dans `assets/` à côté.
pub fn export(vault: &Vault, markdown: &str, dest: &Path) -> Result<usize> {
    let dir = dest.parent().ok_or_else(|| AppError::Invalid("Destination invalide".into()))?;
    let assets = dir.join("assets");
    let mut copied = 0;
    let mut err = None;
    let out = rewrite_vault_targets(markdown, |target| {
        let id = target.strip_prefix(SCHEME)?;
        let f = match files::get(&vault.conn, id) {
            Ok(Some(f)) => f,
            _ => return None,
        };
        let name = format!("{}.{}", &f.id[..16], f.ext);
        if let Err(e) = fs::create_dir_all(&assets).and_then(|_| {
            fs::copy(files::file_path(&vault.files_dir(), &f), assets.join(&name)).map(|_| ())
        }) {
            err = Some(e);
            return None;
        }
        copied += 1;
        Some(format!("assets/{name}"))
    });
    if let Some(e) = err {
        return Err(e.into());
    }
    fs::write(dest, out)?;
    Ok(copied)
}

/// Un fichier à écrire lors de l'export du coffre : chemin relatif (`Dossier/Page.md`, `Base.csv`,
/// `Dessin.svg`) et contenu. Seul le Markdown voit ses liens d'images réécrits.
#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportEntry {
    pub path: String,
    pub content: String,
}

/// Chemin relatif sûr : pas d'absolu, pas de `..`, composants nettoyés.
pub fn safe_relative(path: &str) -> Option<PathBuf> {
    let mut out = PathBuf::new();
    for part in path.split(['/', '\\']) {
        if part.trim() == ".." {
            return None;
        }
        let clean: String = part
            .chars()
            .map(|c| if matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*') || c.is_control() { '_' } else { c })
            .collect();
        let clean = clean.trim().trim_end_matches('.').to_string();
        if clean.is_empty() {
            continue;
        }
        out.push(clean);
    }
    (!out.as_os_str().is_empty()).then_some(out)
}

/// Écrit plusieurs fichiers dans `dir`, en gardant l'arborescence ; les images vont dans `dir/assets`.
/// Renvoie le nombre de fichiers écrits, images non comprises.
pub fn export_many(vault: &Vault, dir: &Path, entries: &[ExportEntry]) -> Result<usize> {
    fs::create_dir_all(dir)?;
    let mut written = 0;
    for e in entries {
        let rel = safe_relative(&e.path).ok_or_else(|| AppError::Invalid(format!("Chemin invalide : {}", e.path)))?;
        let dest = dir.join(&rel);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)?;
        }
        if !has_ext(&rel, &["md"]) {
            fs::write(&dest, &e.content)?;
            written += 1;
            continue;
        }
        // Les images sont partagées à la racine : lien relatif depuis le sous-dossier de la page.
        let depth = rel.components().count().saturating_sub(1);
        let prefix = "../".repeat(depth);
        let assets = dir.join("assets");
        let mut err = None;
        let out = rewrite_vault_targets(&e.content, |target| {
            let id = target.strip_prefix(SCHEME)?;
            let f = files::get(&vault.conn, id).ok().flatten()?;
            let name = format!("{}.{}", &f.id[..16], f.ext);
            let target_file = assets.join(&name);
            if !target_file.exists() {
                if let Err(e) = fs::create_dir_all(&assets).and_then(|_| fs::copy(files::file_path(&vault.files_dir(), &f), &target_file).map(|_| ())) {
                    err = Some(e);
                    return None;
                }
            }
            Some(format!("{prefix}assets/{name}"))
        });
        if let Some(e) = err {
            return Err(e.into());
        }
        fs::write(&dest, out)?;
        written += 1;
    }
    Ok(written)
}

/// Un fichier Markdown trouvé lors de l'import d'un dossier (Obsidian, Notion, autre).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedFile {
    /// Dossiers parents, relatifs au dossier importé (`["Projets", "2026"]`), noms nettoyés.
    pub folders: Vec<String>,
    /// Nom du fichier sans extension, nettoyé (sert à rattacher les sous-pages Notion).
    pub name: String,
    pub title: String,
    pub markdown: String,
    /// Chemin relatif d'origine, séparateurs `/` (sert à relier les liens `[texte](Autre.md)`).
    pub path: String,
}

/// Une table CSV trouvée dans l'import (base de données Notion exportée).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedCsv {
    pub folders: Vec<String>,
    pub title: String,
    pub text: String,
}

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImportedTree {
    pub files: Vec<ImportedFile>,
    pub csvs: Vec<ImportedCsv>,
}

/// Retire l'identifiant qu'ajoute Notion à la fin des noms (`Page 1a2b…32 hex`).
pub fn clean_name(name: &str) -> String {
    let n = name.trim();
    if let Some((head, tail)) = n.rsplit_once(' ') {
        if tail.len() == 32 && tail.chars().all(|c| c.is_ascii_hexdigit()) {
            return head.trim().to_string();
        }
    }
    n.to_string()
}

const MAX_IMPORT_FILES: usize = 5000;
const MAX_UNZIPPED_BYTES: u64 = 4 * 1024 * 1024 * 1024;

fn has_ext(p: &Path, exts: &[&str]) -> bool {
    p.extension().and_then(|x| x.to_str()).is_some_and(|x| exts.iter().any(|e| x.eq_ignore_ascii_case(e)))
}

/// Décompresse `zip_path` dans `dest` (protégé contre les chemins `../`), puis les ZIP
/// qu'il contient (Notion découpe les gros exports en `Part-1.zip`, `Part-2.zip`…).
pub fn unzip_all(zip_path: &Path, dest: &Path) -> Result<()> {
    let mut total = 0u64;
    let mut queue = vec![(zip_path.to_path_buf(), dest.to_path_buf(), false)];
    while let Some((zp, out, remove)) = queue.pop() {
        let file = fs::File::open(&zp)?;
        let mut archive = zip::ZipArchive::new(file).map_err(|e| AppError::Invalid(format!("Archive illisible : {e}")))?;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| AppError::Invalid(format!("Archive illisible : {e}")))?;
            let Some(rel) = entry.enclosed_name() else { continue };
            let target = out.join(rel);
            if entry.is_dir() {
                fs::create_dir_all(&target)?;
                continue;
            }
            total += entry.size();
            if total > MAX_UNZIPPED_BYTES {
                return Err(AppError::Invalid("Archive trop volumineuse (plus de 4 Go une fois décompressée).".into()));
            }
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent)?;
            }
            let mut w = fs::File::create(&target)?;
            std::io::copy(&mut entry, &mut w)?;
            if has_ext(&target, &["zip"]) {
                let inner = target.with_extension("");
                queue.push((target.clone(), inner, true));
            }
        }
        if remove {
            fs::remove_file(&zp).ok();
        }
    }
    Ok(())
}

/// Dossier temporaire supprimé à la fin de l'import.
struct TempDir(PathBuf);
impl Drop for TempDir {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).ok();
    }
}

/// Importe un dossier ou une archive ZIP (export Notion) : tous les `.md`, images locales
/// comprises, et les `.csv` (bases Notion). Les dossiers cachés (`.obsidian`, `.git`…) sont ignorés.
pub fn import_dir(vault: &Vault, root: &Path) -> Result<ImportedTree> {
    if root.is_file() && has_ext(root, &["zip"]) {
        let tmp = TempDir(std::env::temp_dir().join(format!("carnet-import-{}", crate::util::new_id())));
        unzip_all(root, &tmp.0)?;
        // Un export Notion contient souvent un seul dossier racine : on le traverse.
        let mut inner = tmp.0.clone();
        loop {
            let entries: Vec<_> = fs::read_dir(&inner)?.filter_map(|e| e.ok()).filter(|e| !e.file_name().to_string_lossy().starts_with('.')).collect();
            if entries.len() == 1 && entries[0].path().is_dir() {
                inner = entries[0].path();
            } else {
                break;
            }
        }
        return walk(vault, &inner);
    }
    if !root.is_dir() {
        return Err(AppError::Invalid("Choisis un dossier ou une archive .zip".into()));
    }
    walk(vault, root)
}

fn walk(vault: &Vault, root: &Path) -> Result<ImportedTree> {
    // 1) Inventaire : fichiers Markdown, CSV et index des pièces par nom (pour `![[image.png]]`).
    let mut mds = Vec::new();
    let mut csvs = Vec::new();
    let mut by_name: HashMap<String, PathBuf> = HashMap::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let mut entries: Vec<_> = fs::read_dir(&dir)?.filter_map(|e| e.ok()).collect();
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            let p = e.path();
            let name = e.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            if p.is_dir() {
                stack.push(p);
            } else if has_ext(&p, &["md", "markdown"]) {
                if mds.len() >= MAX_IMPORT_FILES {
                    return Err(AppError::Invalid(format!("Plus de {MAX_IMPORT_FILES} fichiers : importe un dossier plus petit.")));
                }
                mds.push(p);
            } else if has_ext(&p, &["csv"]) {
                csvs.push(p);
            } else {
                by_name.entry(name.to_lowercase()).or_insert(p);
            }
        }
    }
    let rel_folders = |p: &Path| -> Vec<String> {
        let rel = p.parent().and_then(|d| d.strip_prefix(root).ok()).map(Path::to_path_buf).unwrap_or_default();
        rel.components().map(|c| clean_name(&c.as_os_str().to_string_lossy())).collect()
    };
    let mut tree = ImportedTree::default();
    for p in &mds {
        let imp = import_with(vault, p, Some(&by_name))?;
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("Import");
        let path = p.strip_prefix(root).unwrap_or(p).components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/");
        tree.files.push(ImportedFile { folders: rel_folders(p), name: clean_name(stem), title: clean_name(&imp.title), markdown: imp.markdown, path });
    }
    // Notion exporte deux CSV par base : `Base.csv` (vue) et `Base_all.csv` (toutes les lignes).
    let all: std::collections::HashSet<PathBuf> = csvs
        .iter()
        .filter_map(|p| {
            let stem = p.file_stem()?.to_str()?;
            stem.strip_suffix("_all").map(|s| p.with_file_name(format!("{s}.csv")))
        })
        .collect();
    for p in &csvs {
        if all.contains(p) {
            continue;
        }
        let Ok(text) = fs::read_to_string(p) else { continue };
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("Base");
        let stem = stem.strip_suffix("_all").unwrap_or(stem);
        tree.csvs.push(ImportedCsv { folders: rel_folders(p), title: clean_name(stem), text: text.trim_start_matches('\u{feff}').to_string() });
    }
    tree.files.sort_by(|a, b| a.folders.cmp(&b.folders).then(a.title.cmp(&b.title)));
    tree.csvs.sort_by(|a, b| a.folders.cmp(&b.folders).then(a.title.cmp(&b.title)));
    Ok(tree)
}

/// `![[image.png]]` ou `![[image.png|300]]` (Obsidian) → `![](<chemin>)` quand le fichier est connu.
fn obsidian_embeds(md: &str, base: &Path, by_name: &HashMap<String, PathBuf>) -> String {
    let mut out = String::with_capacity(md.len());
    let mut rest = md;
    while let Some(start) = rest.find("![[") {
        let Some(end) = rest[start..].find("]]") else { break };
        let inner = &rest[start + 3..start + end];
        let target = inner.split('|').next().unwrap_or("").trim();
        out.push_str(&rest[..start]);
        let resolved = if target.is_empty() || target.contains('\n') {
            None
        } else {
            let direct = base.join(target);
            if direct.is_file() {
                Some(direct)
            } else {
                by_name.get(&target.rsplit('/').next().unwrap_or(target).to_lowercase()).cloned()
            }
        };
        match resolved {
            Some(p) if !has_ext(&p, &["md", "markdown"]) => {
                out.push_str(&format!("![{}](<{}>)", target.rsplit('/').next().unwrap_or(target), p.display()));
            }
            _ => out.push_str(&rest[start..start + end + 2]),
        }
        rest = &rest[start + end + 2..];
    }
    out.push_str(rest);
    out
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedMarkdown {
    pub title: String,
    pub markdown: String,
    pub images: usize,
}

/// Lit un fichier Markdown, importe ses images locales dans le coffre et renvoie
/// le texte avec des liens `carnet-file:`. Le premier titre `# ` devient le titre de la page.
pub fn import(vault: &Vault, path: &Path) -> Result<ImportedMarkdown> {
    import_with(vault, path, None)
}

fn import_with(vault: &Vault, path: &Path, by_name: Option<&HashMap<String, PathBuf>>) -> Result<ImportedMarkdown> {
    let text = fs::read_to_string(path)?;
    let base: PathBuf = path.parent().map(Path::to_path_buf).unwrap_or_default();
    let empty = HashMap::new();
    let text = if text.contains("![[") { obsidian_embeds(&text, &base, by_name.unwrap_or(&empty)) } else { text };
    let mut images = 0;
    let md = rewrite_image_targets(&text, |target| {
        if target.contains("://") || target.starts_with("data:") || target.is_empty() {
            return None;
        }
        let decoded = crate::util::percent_decode(target);
        let p = base.join(&decoded);
        if !p.is_file() {
            return None;
        }
        let info = files::import_path(vault, &p).ok()?;
        images += 1;
        Some(format!("{SCHEME}{}", info.id))
    });
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("Import").to_string();
    let (title, body) = split_title(&md).unwrap_or((stem, md.clone()));
    Ok(ImportedMarkdown { title, markdown: body, images })
}

/// Si le document commence par un titre `# `, le sépare du reste.
fn split_title(md: &str) -> Option<(String, String)> {
    let trimmed = md.trim_start_matches(['\u{feff}', '\n', '\r', ' ']);
    let first = trimmed.lines().next()?;
    let title = first.strip_prefix("# ")?.trim().to_string();
    let rest = trimmed[first.len()..].trim_start_matches(['\n', '\r']).to_string();
    Some((title, rest))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rewrites_only_image_targets() {
        let md = "Un [lien](a.png) et ![img](b.png \"titre\") puis ![x](<c d.png>)";
        let out = rewrite_vault_targets("[📎 bail.pdf](carnet-file:ab) et [site](https://x.fr) ![i](carnet-file:cd)", |t| t.strip_prefix(SCHEME).map(|id| format!("assets/{id}")));
        assert_eq!(out, "[📎 bail.pdf](assets/ab) et [site](https://x.fr) ![i](assets/cd)");
        let out = rewrite_image_targets(md, |t| Some(format!("X-{t}")));
        assert_eq!(out, "Un [lien](a.png) et ![img](X-b.png \"titre\") puis ![x](X-c d.png)");
    }

    #[test]
    fn splits_leading_title() {
        assert_eq!(split_title("# Bonjour\n\nTexte").unwrap(), ("Bonjour".into(), "Texte".into()));
        assert!(split_title("Texte\n# Pas en tête").is_none());
    }
}
