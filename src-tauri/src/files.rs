//! Fichiers du coffre : import, comptage de références, suppression synchronisée, nettoyage.
//!
//! Nom sur disque : `files/<catégorie>/<sha256>.<ext>`. Le hash rend le nom stable,
//! sans conflit, et dédoublonne automatiquement un même fichier importé deux fois.

use crate::error::{AppError, Result};
use crate::util::now_ms;
use crate::vault::{Vault, FILE_CATEGORIES};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeSet, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub id: String,
    pub category: String,
    pub ext: String,
    pub mime: String,
    pub size: i64,
    pub original_name: Option<String>,
    pub orphaned_at: Option<i64>,
}

const IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif", "ico"];

pub fn mime_for_ext(ext: &str) -> &'static str {
    match ext {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "pdf" => "application/pdf",
        "json" => "application/json",
        "txt" | "md" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn normalize_ext(name: &str) -> String {
    let ext = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("bin")
        .to_ascii_lowercase();
    if ext.chars().all(|c| c.is_ascii_alphanumeric()) && !ext.is_empty() && ext.len() <= 10 {
        ext
    } else {
        "bin".into()
    }
}

pub fn category_for_ext(ext: &str) -> &'static str {
    if IMAGE_EXTS.contains(&ext) { "images" } else { "documents" }
}

pub fn file_path(files_dir: &Path, f: &FileInfo) -> PathBuf {
    files_dir.join(&f.category).join(format!("{}.{}", f.id, f.ext))
}

pub fn get(conn: &Connection, id: &str) -> Result<Option<FileInfo>> {
    Ok(conn
        .query_row(
            "SELECT id, category, ext, mime, size, original_name, orphaned_at FROM files WHERE id = ?1",
            [id],
            |r| {
                Ok(FileInfo {
                    id: r.get(0)?,
                    category: r.get(1)?,
                    ext: r.get(2)?,
                    mime: r.get(3)?,
                    size: r.get(4)?,
                    original_name: r.get(5)?,
                    orphaned_at: r.get(6)?,
                })
            },
        )
        .optional()?)
}

/// Importe des octets dans le coffre. Le fichier commence orphelin : il ne compte
/// comme utilisé qu'une fois qu'une page enregistrée y fait référence.
pub fn import_bytes(vault: &Vault, original_name: &str, bytes: &[u8]) -> Result<FileInfo> {
    if bytes.is_empty() {
        return Err(AppError::Invalid("Fichier vide".into()));
    }
    let id = hex::encode(Sha256::digest(bytes));
    if let Some(existing) = get(&vault.conn, &id)? {
        let path = file_path(&vault.files_dir(), &existing);
        if !path.is_file() {
            write_atomic(&path, bytes)?; // le fichier avait disparu du disque : on le reconstitue
        }
        return Ok(existing);
    }
    let ext = normalize_ext(original_name);
    let category = category_for_ext(&ext).to_string();
    let info = FileInfo {
        id: id.clone(),
        mime: mime_for_ext(&ext).to_string(),
        category,
        ext,
        size: bytes.len() as i64,
        original_name: Some(original_name.to_string()),
        orphaned_at: Some(now_ms()),
    };
    write_atomic(&file_path(&vault.files_dir(), &info), bytes)?;
    let text = crate::doc_text::is_readable(&info.ext).then(|| crate::doc_text::extract(&info.ext, bytes));
    vault.conn.execute(
        "INSERT INTO files (id, category, ext, mime, size, original_name, created_at, orphaned_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
        params![info.id, info.category, info.ext, info.mime, info.size, info.original_name, now_ms()],
    )?;
    if let Some(text) = text {
        vault.conn.execute("INSERT OR REPLACE INTO file_text (file_id, text) VALUES (?1, ?2)", params![info.id, text])?;
    }
    Ok(info)
}

/// Un document ajouté avant que Carnet ne sache lire son texte, s'il en reste.
pub fn next_unread(conn: &Connection) -> Result<Option<String>> {
    let mut stmt = conn.prepare("SELECT id, ext FROM files WHERE category <> 'images' AND id NOT IN (SELECT file_id FROM file_text)")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    for r in rows {
        let (id, ext) = r?;
        if crate::doc_text::is_readable(&ext) {
            return Ok(Some(id));
        }
    }
    Ok(None)
}

/// Lit le texte d'un document et le rend cherchable dans ses pages. Illisible ou absent, il est noté vide.
pub fn read_text(vault: &Vault, id: &str) -> Result<()> {
    let Some(f) = get(&vault.conn, id)? else { return Ok(()) };
    let text = fs::read(file_path(&vault.files_dir(), &f)).map(|b| crate::doc_text::extract(&f.ext, &b)).unwrap_or_default();
    vault.conn.execute("INSERT OR REPLACE INTO file_text (file_id, text) VALUES (?1, ?2)", params![id, text])?;
    let mut stmt = vault.conn.prepare("SELECT page_id FROM file_refs WHERE file_id = ?1")?;
    let pages = stmt.query_map([id], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    pages.iter().try_for_each(|p| crate::search::index_files(&vault.conn, p))
}

pub fn import_path(vault: &Vault, src: &Path) -> Result<FileInfo> {
    let bytes = fs::read(src)?;
    let name = src.file_name().and_then(|n| n.to_str()).unwrap_or("fichier");
    import_bytes(vault, name, &bytes)
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("part");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

pub fn refs_of_page(conn: &Connection, page_id: &str) -> Result<Vec<String>> {
    let mut stmt = conn.prepare("SELECT file_id FROM file_refs WHERE page_id = ?1")?;
    let ids = stmt.query_map([page_id], |r| r.get(0))?;
    Ok(ids.collect::<rusqlite::Result<_>>()?)
}

pub fn ref_count(conn: &Connection, file_id: &str) -> Result<i64> {
    Ok(conn.query_row("SELECT COUNT(*) FROM file_refs WHERE file_id = ?1", [file_id], |r| r.get(0))?)
}

/// Remplace les références d'une page. Les fichiers qui ne sont plus référencés nulle
/// part sont marqués orphelins ; ceux qui le redeviennent sont « ressuscités ».
/// Les identifiants inconnus (références cassées) sont ignorés.
pub fn set_page_refs(conn: &Connection, page_id: &str, file_ids: &BTreeSet<String>) -> Result<()> {
    // Une fiche garde aussi les fichiers de ses colonnes, même quand sa page est verrouillée.
    let mut file_ids = file_ids.clone();
    file_ids.extend(crate::databases::value_files(conn, page_id)?);
    let old = refs_of_page(conn, page_id)?;
    conn.execute("DELETE FROM file_refs WHERE page_id = ?1", [page_id])?;
    for f in &file_ids {
        let n = conn.execute(
            "INSERT OR IGNORE INTO file_refs (page_id, file_id) SELECT ?1, id FROM files WHERE id = ?2",
            params![page_id, f],
        )?;
        if n > 0 {
            conn.execute("UPDATE files SET orphaned_at = NULL WHERE id = ?1", [f])?;
        }
    }
    let removed: Vec<String> = old.into_iter().filter(|f| !file_ids.contains(f)).collect();
    mark_orphans(conn, &removed)?;
    crate::search::index_files(conn, page_id)
}

/// Marque orphelins les fichiers de la liste qui n'ont plus aucune référence.
pub fn mark_orphans(conn: &Connection, file_ids: &[String]) -> Result<()> {
    for f in file_ids {
        conn.execute(
            "UPDATE files SET orphaned_at = ?2
             WHERE id = ?1 AND orphaned_at IS NULL
               AND NOT EXISTS (SELECT 1 FROM file_refs WHERE file_id = ?1)",
            params![f, now_ms()],
        )?;
    }
    Ok(())
}

/// Fichiers qu'aucune page n'utilise, ni dans son contenu ni dans son historique.
pub fn list_orphans(conn: &Connection) -> Result<Vec<FileInfo>> {
    let mut stmt = conn.prepare(
        "SELECT id FROM files WHERE NOT EXISTS (SELECT 1 FROM file_refs r WHERE r.file_id = files.id)",
    )?;
    let mut ids: Vec<String> = stmt.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    if !ids.is_empty() {
        let kept = crate::versions::used_files(conn, None)?;
        ids.retain(|id| !kept.contains(id));
    }
    ids.iter().filter_map(|id| get(conn, id).transpose()).collect()
}

/// Efface de la base **et du disque** tous les fichiers qui ne sont plus référencés.
/// Renvoie le nombre de fichiers supprimés.
pub fn purge_orphans(vault: &Vault) -> Result<usize> {
    let orphans = list_orphans(&vault.conn)?;
    let dir = vault.files_dir();
    for f in &orphans {
        let p = file_path(&dir, f);
        match fs::remove_file(&p) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
        vault.conn.execute("DELETE FROM files WHERE id = ?1", [&f.id])?;
    }
    Ok(orphans.len())
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CleanupReport {
    /// Fichiers présents dans `files/` mais inconnus de la base.
    pub untracked_files: Vec<String>,
    /// Fichiers connus de la base mais absents du disque.
    pub missing_files: Vec<String>,
    /// Fichiers connus de la base qui ne sont plus utilisés par aucune page.
    pub orphaned_files: Vec<String>,
    /// Références (page → fichier) dont le fichier est absent du disque.
    pub broken_refs: Vec<BrokenRef>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrokenRef {
    pub page_id: String,
    pub page_title: String,
    pub file_id: String,
}

/// Analyse le coffre sans rien modifier.
pub fn scan(vault: &Vault) -> Result<CleanupReport> {
    let conn = &vault.conn;
    let dir = vault.files_dir();
    let mut stmt = conn.prepare("SELECT id FROM files")?;
    let known_ids: Vec<String> = stmt.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    let known: Vec<FileInfo> = known_ids.iter().filter_map(|id| get(conn, id).transpose()).collect::<Result<_>>()?;
    let mut expected: HashSet<PathBuf> = known.iter().map(|f| file_path(&dir, f)).collect();
    expected.extend(crate::locked::known_paths(vault)?);

    let mut report = CleanupReport::default();
    for cat in FILE_CATEGORIES {
        let Ok(entries) = fs::read_dir(dir.join(cat)) else { continue };
        for e in entries.flatten() {
            let p = e.path();
            if p.is_file() && !expected.contains(&p) {
                report.untracked_files.push(format!("{cat}/{}", e.file_name().to_string_lossy()));
            }
        }
    }
    report.untracked_files.sort();
    let missing: HashSet<String> =
        known.iter().filter(|f| !file_path(&dir, f).is_file()).map(|f| f.id.clone()).collect();
    report.missing_files = known.iter().filter(|f| missing.contains(&f.id)).map(|f| format!("{}.{}", f.id, f.ext)).collect();
    report.orphaned_files = list_orphans(conn)?.into_iter().map(|f| format!("{}.{}", f.id, f.ext)).collect();

    let mut stmt = conn.prepare(
        "SELECT r.page_id, p.title, r.file_id FROM file_refs r JOIN pages p ON p.id = r.page_id",
    )?;
    let refs = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)))?;
    for r in refs {
        let (page_id, page_title, file_id) = r?;
        if missing.contains(&file_id) {
            report.broken_refs.push(BrokenRef { page_id, page_title, file_id });
        }
    }
    Ok(report)
}

/// Applique le nettoyage : supprime les fichiers non suivis (déplacés dans
/// `backups/untracked-<date>/` par prudence) et les fichiers orphelins.
pub fn cleanup(vault: &Vault) -> Result<CleanupReport> {
    let report = scan(vault)?;
    if !report.untracked_files.is_empty() {
        let quarantine = vault
            .backup_dir()
            .join(format!("untracked-{}", chrono::Local::now().format("%Y%m%d-%H%M%S")));
        for rel in &report.untracked_files {
            let src = vault.files_dir().join(rel);
            let dst = quarantine.join(rel);
            fs::create_dir_all(dst.parent().unwrap_or(&quarantine))?;
            if fs::rename(&src, &dst).is_err() {
                fs::copy(&src, &dst)?;
                fs::remove_file(&src)?;
            }
        }
    }
    // Les lignes dont le fichier a disparu et qui ne sont plus référencées sont retirées.
    purge_orphans(vault)?;
    crate::locked::purge_orphans(vault)?;
    Ok(report)
}
