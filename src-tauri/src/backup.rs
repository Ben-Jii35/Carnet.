//! Sauvegardes : archive ZIP horodatée contenant une copie cohérente de la base
//! (API de backup SQLite) et le dossier `files/`. Rotation et restauration.

use crate::backup_lock;
use crate::db;
use crate::error::{AppError, Result};
use crate::vault::{Vault, BACKUPS_DIR, CONFIG_FILE, DB_FILE, FILES_DIR};
use rusqlite::backup::Backup;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;
use zip::write::SimpleFileOptions;

const MANIFEST: &str = "carnet-backup.json";
const WORK_DIR: &str = ".backup-tmp";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub vault_id: String,
    pub vault_name: String,
    pub schema_version: i64,
    pub created_at: i64,
    pub app_version: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntry {
    pub file_name: String,
    pub path: String,
    pub size: u64,
    pub created_at: i64,
    /// Chiffrée : le mot de passe est nécessaire pour la restaurer ailleurs.
    pub protected: bool,
}

/// Préfixe des archives d'un coffre : permet la rotation même si plusieurs
/// coffres partagent le même dossier de sauvegarde.
fn prefix(vault: &Vault) -> String {
    let short: String = vault.config.id.chars().filter(|c| c.is_ascii_alphanumeric()).take(8).collect();
    format!("carnet_{short}_")
}

/// Copie cohérente de la base, même si elle est en cours d'utilisation.
pub fn snapshot_db(conn: &Connection, dest: &Path) -> Result<()> {
    let mut dst = Connection::open(dest)?;
    {
        let b = Backup::new(conn, &mut dst)?;
        b.run_to_completion(256, Duration::from_millis(0), None)?;
    }
    // Copie autonome (pas de -wal à côté).
    dst.execute_batch("PRAGMA journal_mode = DELETE;")?;
    Ok(())
}

/// Crée une sauvegarde puis applique la rotation. Renvoie l'archive créée.
pub fn create(vault: &Vault) -> Result<BackupEntry> {
    let dir = vault.backup_dir();
    // Dossier choisi mais absent (clé USB retirée) : ne pas le recréer ailleurs en silence.
    if dir != vault.root.join(BACKUPS_DIR) && !dir.is_dir() {
        return Err(AppError::Invalid(format!("Le dossier des sauvegardes est introuvable : {}", dir.display())));
    }
    fs::create_dir_all(&dir)?;
    let now = chrono::Local::now();
    let lock = vault.config.backup_lock.as_ref();
    let ext = if lock.is_some() { backup_lock::EXTENSION } else { "zip" };
    let mut name = format!("{}{}.{ext}", prefix(vault), now.format("%Y%m%d-%H%M%S"));
    let mut n = 1;
    while dir.join(&name).exists() {
        name = format!("{}{}-{n}.{ext}", prefix(vault), now.format("%Y%m%d-%H%M%S"));
        n += 1;
    }
    let final_path = dir.join(&name);
    let tmp_path = dir.join(format!(".{name}.part"));
    // Sauvegarde protégée : rien en clair, même un instant, dans le dossier de destination
    // (clé USB, dossier synchronisé). Tout se prépare dans le coffre.
    let work = if lock.is_some() { vault.root.join(WORK_DIR) } else { dir.clone() };
    if lock.is_some() {
        let _ = fs::remove_dir_all(&work);
        fs::create_dir_all(&work)?;
    }
    let snap = work.join(format!(".{name}.db"));
    let zip_path = if lock.is_some() { work.join("archive.zip") } else { tmp_path.clone() };

    let result = (|| -> Result<()> {
        snapshot_db(&vault.conn, &snap)?;
        let mut zip = zip::ZipWriter::new(File::create(&zip_path)?);
        let opts = SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated)
            .large_file(true);
        let manifest = Manifest {
            vault_id: vault.config.id.clone(),
            vault_name: vault.config.name.clone(),
            schema_version: db::schema_version(&vault.conn)?,
            created_at: crate::util::now_ms(),
            app_version: env!("CARGO_PKG_VERSION").into(),
        };
        zip.start_file(MANIFEST, opts)?;
        zip.write_all(&serde_json::to_vec_pretty(&manifest)?)?;
        add_file(&mut zip, &snap, DB_FILE, opts)?;
        add_file(&mut zip, &vault.root.join(CONFIG_FILE), CONFIG_FILE, opts)?;
        add_dir(&mut zip, &vault.files_dir(), FILES_DIR, opts)?;
        zip.finish()?.sync_all()?;
        if let Some(p) = lock {
            backup_lock::encrypt(&zip_path, &tmp_path, p)?;
        }
        fs::rename(&tmp_path, &final_path)?;
        Ok(())
    })();
    let _ = fs::remove_file(&snap);
    if lock.is_some() {
        let _ = fs::remove_dir_all(&work);
    }
    if result.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }
    result?;
    rotate(vault)?;
    entry(&final_path)
}

fn add_file(zip: &mut zip::ZipWriter<File>, src: &Path, name: &str, opts: SimpleFileOptions) -> Result<()> {
    zip.start_file(name, opts)?;
    std::io::copy(&mut File::open(src)?, zip)?;
    Ok(())
}

fn add_dir(zip: &mut zip::ZipWriter<File>, dir: &Path, prefix: &str, opts: SimpleFileOptions) -> Result<()> {
    zip.add_directory(format!("{prefix}/"), opts)?;
    let mut entries: Vec<_> = fs::read_dir(dir)?.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for e in entries {
        let name = format!("{prefix}/{}", e.file_name().to_string_lossy());
        let p = e.path();
        if p.is_dir() {
            add_dir(zip, &p, &name, opts)?;
        } else if p.extension().is_none_or(|x| x != "part") {
            add_file(zip, &p, &name, opts)?;
        }
    }
    Ok(())
}

fn entry(path: &Path) -> Result<BackupEntry> {
    let meta = fs::metadata(path)?;
    let created_at = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    Ok(BackupEntry {
        file_name: path.file_name().unwrap_or_default().to_string_lossy().into_owned(),
        path: path.to_string_lossy().into_owned(),
        size: meta.len(),
        created_at,
        protected: path.extension().is_some_and(|x| x == backup_lock::EXTENSION),
    })
}

/// Sauvegardes de ce coffre, de la plus récente à la plus ancienne.
pub fn list(vault: &Vault) -> Result<Vec<BackupEntry>> {
    let dir = vault.backup_dir();
    if !dir.is_dir() {
        return Ok(vec![]);
    }
    let pre = prefix(vault);
    let mut paths: Vec<PathBuf> = fs::read_dir(&dir)?
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            let n = p.file_name().unwrap_or_default().to_string_lossy();
            n.starts_with(&pre) && (n.ends_with(".zip") || n.ends_with(&format!(".{}", backup_lock::EXTENSION)))
        })
        .collect();
    // Le nom contient la date au format triable.
    paths.sort();
    paths.reverse();
    paths.iter().map(|p| entry(p)).collect()
}

/// Supprime les sauvegardes les plus anciennes au-delà de `keep`.
pub fn rotate(vault: &Vault) -> Result<usize> {
    let keep = vault.config.settings.backup.keep.max(1);
    let all = list(vault)?;
    let mut removed = 0;
    for old in all.iter().skip(keep) {
        fs::remove_file(&old.path)?;
        removed += 1;
    }
    Ok(removed)
}

pub fn read_manifest(archive: &Path) -> Result<Manifest> {
    let mut zip = zip::ZipArchive::new(File::open(archive)?)?;
    let mut s = String::new();
    zip.by_name(MANIFEST)
        .map_err(|_| AppError::Invalid("Ce fichier n'est pas une sauvegarde Carnet".into()))?
        .read_to_string(&mut s)?;
    Ok(serde_json::from_str(&s)?)
}

/// Restaure une archive dans le coffre (`vault.db` et `files/`). `vault.json`
/// (nom, réglages) est conservé. Une sauvegarde de sécurité de l'état actuel est
/// faite avant. Le coffre est consommé puis rouvert.
pub fn restore(vault: Vault, archive: &Path) -> Result<(Vault, BackupEntry)> {
    restore_with(vault, archive, None)
}

/// Comme [`restore`], avec le mot de passe d'une archive protégée (inutile si le coffre a la clé).
pub fn restore_with(vault: Vault, archive: &Path, password: Option<&str>) -> Result<(Vault, BackupEntry)> {
    if !backup_lock::is_protected(archive)? {
        return restore_zip(vault, archive);
    }
    let work = vault.root.join(".restore-archive");
    let _ = fs::remove_dir_all(&work);
    fs::create_dir_all(&work)?;
    let zip = work.join("archive.zip");
    let result = backup_lock::decrypt(archive, &zip, password, vault.config.backup_lock.as_ref())
        .and_then(|()| restore_zip(vault, &zip));
    let _ = fs::remove_dir_all(&work);
    result
}

fn restore_zip(vault: Vault, archive: &Path) -> Result<(Vault, BackupEntry)> {
    let manifest = read_manifest(archive)?;
    if manifest.schema_version > db::SCHEMA_VERSION {
        return Err(AppError::Invalid(
            "Cette sauvegarde vient d'une version plus récente de Carnet".into(),
        ));
    }
    // 1. Extraction dans un dossier temporaire du coffre (même disque → renommages atomiques).
    let root = vault.root.clone();
    let staging = root.join(".restore-tmp");
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging)?;
    extract(archive, &staging)?;
    if !staging.join(DB_FILE).is_file() {
        let _ = fs::remove_dir_all(&staging);
        return Err(AppError::Invalid("Archive incomplète : vault.db manquant".into()));
    }
    // Vérifie que la base extraite s'ouvre et passe le contrôle d'intégrité.
    {
        let c = Connection::open(staging.join(DB_FILE))?;
        let ok: String = c.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
        if ok != "ok" {
            let _ = fs::remove_dir_all(&staging);
            return Err(AppError::Invalid(format!("Base de la sauvegarde corrompue : {ok}")));
        }
    }
    // 2. Sauvegarde de sécurité de l'état actuel.
    let safety = create(&vault)?;
    // 3. Fermeture de la base puis remplacement.
    drop(vault);
    let old = root.join(".restore-old");
    let _ = fs::remove_dir_all(&old);
    fs::create_dir_all(&old)?;
    for f in [DB_FILE, "vault.db-wal", "vault.db-shm"] {
        let p = root.join(f);
        if p.exists() {
            fs::rename(&p, old.join(f))?;
        }
    }
    if root.join(FILES_DIR).exists() {
        fs::rename(root.join(FILES_DIR), old.join(FILES_DIR))?;
    }
    fs::rename(staging.join(DB_FILE), root.join(DB_FILE))?;
    if staging.join(FILES_DIR).is_dir() {
        fs::rename(staging.join(FILES_DIR), root.join(FILES_DIR))?;
    }
    let _ = fs::remove_dir_all(&staging);
    // 4. Réouverture (applique les migrations si l'archive est plus ancienne).
    match Vault::open(&root) {
        Ok(v) => {
            let _ = fs::remove_dir_all(&old);
            Ok((v, safety))
        }
        Err(e) => {
            // Retour arrière : on remet l'ancien état en place.
            let _ = fs::remove_file(root.join(DB_FILE));
            let _ = fs::remove_dir_all(root.join(FILES_DIR));
            for f in [DB_FILE, "vault.db-wal", "vault.db-shm", FILES_DIR] {
                if old.join(f).exists() {
                    let _ = fs::rename(old.join(f), root.join(f));
                }
            }
            let _ = fs::remove_dir_all(&old);
            Err(e)
        }
    }
}

/// Extrait l'archive en refusant tout chemin qui sortirait du dossier cible.
fn extract(archive: &Path, dest: &Path) -> Result<()> {
    let mut zip = zip::ZipArchive::new(File::open(archive)?)?;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i)?;
        let Some(rel) = f.enclosed_name() else {
            return Err(AppError::Invalid(format!("Chemin dangereux dans l'archive : {}", f.name())));
        };
        let out = dest.join(rel);
        if f.is_dir() {
            fs::create_dir_all(&out)?;
        } else {
            if let Some(p) = out.parent() {
                fs::create_dir_all(p)?;
            }
            std::io::copy(&mut f, &mut File::create(&out)?)?;
        }
    }
    Ok(())
}
