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
