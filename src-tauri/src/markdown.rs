//! Import / export Markdown. La conversion document ↔ Markdown est faite par l'éditeur
//! (front) ; Rust gère les fichiers : copie des images et réécriture des liens.
//!
//! Dans le Markdown échangé avec le front, une image du coffre s'écrit
//! `![alt](carnet-file:<sha256>)`.

use crate::error::{AppError, Result};
use crate::files;
use crate::vault::Vault;
use serde::Serialize;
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

/// Écrit `markdown` dans `dest` et copie les images du coffre dans `assets/` à côté.
pub fn export(vault: &Vault, markdown: &str, dest: &Path) -> Result<usize> {
    let dir = dest.parent().ok_or_else(|| AppError::Invalid("Destination invalide".into()))?;
    let assets = dir.join("assets");
    let mut copied = 0;
    let mut err = None;
    let out = rewrite_image_targets(markdown, |target| {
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

/// Une page à écrire lors de l'export du coffre : chemin relatif (`Dossier/Page.md`) et contenu.
#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportEntry {
    pub path: String,
    pub markdown: String,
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

/// Exporte plusieurs pages dans `dir`, en gardant l'arborescence ; les images vont dans `dir/assets`.
/// Renvoie le nombre de fichiers Markdown écrits.
pub fn export_many(vault: &Vault, dir: &Path, entries: &[ExportEntry]) -> Result<usize> {
    fs::create_dir_all(dir)?;
    let mut written = 0;
    for e in entries {
        let rel = safe_relative(&e.path).ok_or_else(|| AppError::Invalid(format!("Chemin invalide : {}", e.path)))?;
        let dest = dir.join(&rel);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)?;
        }
        // Les images sont partagées à la racine : lien relatif depuis le sous-dossier de la page.
        let depth = rel.components().count().saturating_sub(1);
        let prefix = "../".repeat(depth);
        let assets = dir.join("assets");
        let mut err = None;
        let out = rewrite_image_targets(&e.markdown, |target| {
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
    /// Dossiers parents, relatifs au dossier importé (`["Projets", "2026"]`).
    pub folders: Vec<String>,
    pub title: String,
    pub markdown: String,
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

/// Parcourt un dossier et importe tous ses `.md` (images locales comprises).
/// Les dossiers cachés (`.obsidian`, `.git`, `.trash`…) sont ignorés.
pub fn import_dir(vault: &Vault, root: &Path) -> Result<Vec<ImportedFile>> {
    if !root.is_dir() {
        return Err(AppError::Invalid("Ce n'est pas un dossier".into()));
    }
    let mut out = Vec::new();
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
            } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("md") || x.eq_ignore_ascii_case("markdown")) {
                if out.len() >= MAX_IMPORT_FILES {
                    return Err(AppError::Invalid(format!("Plus de {MAX_IMPORT_FILES} fichiers : importe un dossier plus petit.")));
                }
                let imp = import(vault, &p)?;
                let rel = p.parent().and_then(|d| d.strip_prefix(root).ok()).map(Path::to_path_buf).unwrap_or_default();
                let folders = rel.components().map(|c| clean_name(&c.as_os_str().to_string_lossy())).collect();
                out.push(ImportedFile { folders, title: clean_name(&imp.title), markdown: imp.markdown });
            }
        }
    }
    out.sort_by(|a, b| a.folders.cmp(&b.folders).then(a.title.cmp(&b.title)));
    Ok(out)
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
    let text = fs::read_to_string(path)?;
    let base: PathBuf = path.parent().map(Path::to_path_buf).unwrap_or_default();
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
        let out = rewrite_image_targets(md, |t| Some(format!("X-{t}")));
        assert_eq!(out, "Un [lien](a.png) et ![img](X-b.png \"titre\") puis ![x](X-c d.png)");
    }

    #[test]
    fn splits_leading_title() {
        assert_eq!(split_title("# Bonjour\n\nTexte").unwrap(), ("Bonjour".into(), "Texte".into()));
        assert!(split_title("Texte\n# Pas en tête").is_none());
    }
}
