//! Récupérer une seule page d'une sauvegarde, sans toucher au reste du coffre.
//!
//! La base de l'archive est extraite dans un dossier de travail du coffre, effacé dès que la
//! fenêtre se ferme ([`OpenBackup`] est jeté). La page récupérée est toujours **ajoutée** :
//! rien d'existant n'est remplacé.

use crate::error::{AppError, Result};
use crate::files;
use crate::pages::{self, PageContent, PageMeta};
use crate::vault::{Vault, DB_FILE, FILES_DIR};
use crate::{backup, backup_lock, db};
use rusqlite::Connection;
use serde::Serialize;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

const WORK_DIR: &str = ".backup-pages";

/// Archive ouverte pour y choisir une page.
pub struct OpenBackup {
    /// `Option` pour fermer la base avant d'effacer son dossier (nécessaire sous Windows).
    conn: Option<Connection>,
    zip: PathBuf,
    root: PathBuf,
}

impl Drop for OpenBackup {
    fn drop(&mut self) {
        self.conn.take();
        let _ = fs::remove_dir_all(self.root.join(WORK_DIR));
    }
}

/// Où en est la page aujourd'hui dans le coffre.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PageState {
    /// Absente du coffre, ou dans la corbeille.
    Missing,
    Changed,
    Same,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPage {
    pub id: String,
    pub title: String,
    pub icon: Option<String>,
    pub kind: String,
    /// Titres des dossiers et pages parents, du plus haut au plus proche.
    pub parents: Vec<String>,
    pub updated_at: i64,
    pub state: PageState,
}

fn is_single(p: &PageMeta) -> bool {
    p.trashed_at.is_none() && !p.is_locked && matches!(p.kind.as_str(), pages::KIND_DOCUMENT | pages::KIND_DRAWING | pages::KIND_MINDMAP | pages::KIND_CODE)
}

impl OpenBackup {
    pub fn open(vault: &Vault, archive: &Path, password: Option<&str>) -> Result<Self> {
        let work = vault.root.join(WORK_DIR);
        let _ = fs::remove_dir_all(&work);
        fs::create_dir_all(&work)?;
        // Dès maintenant : le dossier est effacé même si la suite échoue.
        let mut b = Self { conn: None, zip: archive.to_path_buf(), root: vault.root.clone() };
        if backup_lock::is_protected(archive)? {
            b.zip = work.join("archive.zip");
            backup_lock::decrypt(archive, &b.zip, password, vault.config.backup_lock.as_ref())?;
        }
        if backup::read_manifest(&b.zip)?.schema_version > db::SCHEMA_VERSION {
            return Err(AppError::Invalid("Cette sauvegarde vient d'une version plus récente de Carnet".into()));
        }
        let copy = work.join(DB_FILE);
        {
            let mut zip = zip::ZipArchive::new(File::open(&b.zip)?)?;
            let mut src = zip.by_name(DB_FILE).map_err(|_| AppError::Invalid("Archive incomplète : vault.db manquant".into()))?;
            std::io::copy(&mut src, &mut File::create(&copy)?)?;
        }
        // Une sauvegarde ancienne est mise au schéma actuel, dans sa copie seulement.
        b.conn = Some(db::open(&copy)?);
        Ok(b)
    }

    fn db(&self) -> Result<&Connection> {
        self.conn.as_ref().ok_or_else(|| AppError::Invalid("Sauvegarde fermée".into()))
    }

    /// Pages que l'on peut récupérer seules : ni verrouillées, ni bases de données, ni dossiers.
    pub fn list(&self, vault: &Vault) -> Result<Vec<BackupPage>> {
        let all = pages::list(self.db()?)?;
        let by_id: HashMap<&str, &PageMeta> = all.iter().map(|p| (p.id.as_str(), p)).collect();
        let live: HashMap<String, PageMeta> = pages::list(&vault.conn)?.into_iter().map(|p| (p.id.clone(), p)).collect();
        let mut out = Vec::new();
        for p in all.iter().filter(|p| is_single(p)) {
            let mut parents = Vec::new();
            let mut at = p.parent_id.as_deref();
            while let Some(parent) = at.and_then(|id| by_id.get(id)) {
                parents.insert(0, parent.title.clone());
                at = parent.parent_id.as_deref();
            }
            let state = match live.get(&p.id) {
                Some(now) if now.trashed_at.is_none() => {
                    let same = now.title == p.title
                        && !now.is_locked
                        && pages::get_content(&vault.conn, &p.id)?.data == pages::get_content(self.db()?, &p.id)?.data;
                    if same { PageState::Same } else { PageState::Changed }
                }
                _ => PageState::Missing,
            };
            out.push(BackupPage {
                id: p.id.clone(),
                title: p.title.clone(),
                icon: p.icon.clone(),
                kind: p.kind.clone(),
                parents,
                updated_at: p.updated_at,
                state,
            });
        }
        out.sort_by_key(|p| std::cmp::Reverse(p.updated_at));
        Ok(out)
    }

    fn page(&self, id: &str) -> Result<PageMeta> {
        let p = pages::get(self.db()?, id)?;
        if !is_single(&p) {
            return Err(AppError::Invalid("Cette page ne peut pas être récupérée seule.".into()));
        }
        Ok(p)
    }

    pub fn content(&self, id: &str) -> Result<PageContent> {
        self.page(id)?;
        pages::get_content(self.db()?, id)
    }

    /// Remet dans le coffre un fichier de l'archive. Un fichier absent de l'archive est ignoré :
    /// la page revient quand même, sans cette image.
    fn import_file(&self, vault: &Vault, id: &str) -> Result<()> {
        let Some(info) = files::get(self.db()?, id)? else { return Ok(()) };
        let mut zip = zip::ZipArchive::new(File::open(&self.zip)?)?;
        let Ok(mut f) = zip.by_name(&format!("{FILES_DIR}/{}/{}.{}", info.category, info.id, info.ext)) else { return Ok(()) };
        let mut bytes = Vec::new();
        f.read_to_end(&mut bytes)?;
        let name = info.original_name.unwrap_or_else(|| format!("fichier.{}", info.ext));
        files::import_bytes(vault, &name, &bytes)?;
        Ok(())
    }

    /// Ajoute la page au coffre, avec ses images, à sa place d'origine si elle existe encore.
    pub fn restore(&self, vault: &mut Vault, id: &str) -> Result<PageMeta> {
        if vault.root != self.root {
            return Err(AppError::Invalid("Un autre coffre est ouvert.".into()));
        }
        let src = self.page(id)?;
        let content = pages::get_content(self.db()?, id)?;
        for f in pages::derive(&content.format, &content.data).file_ids.iter().chain(src.cover_file.iter()) {
            self.import_file(vault, f)?;
        }
        let live = |id: &str| pages::get(&vault.conn, id).ok().filter(|p| p.trashed_at.is_none());
        // Une ancienne ligne de base de données revient comme une page ordinaire.
        let parent = src.parent_id.as_deref().and_then(live).filter(|p| p.kind != "database").map(|p| p.id);
        let title = match live(id) {
            Some(_) if !src.title.trim().is_empty() => format!("{} (récupérée)", src.title),
            _ => src.title.clone(),
        };
        let page = pages::create(&vault.conn, parent.as_deref(), &title, &src.kind)?;
        let fill = |vault: &mut Vault| -> Result<PageMeta> {
            pages::save_content_raw(&mut vault.conn, &page.id, &content.data)?;
            if src.icon.is_some() {
                pages::set_icon(&vault.conn, &page.id, src.icon.as_deref())?;
            }
            if let Some(c) = src.cover_file.as_deref() {
                if files::get(&vault.conn, c)?.is_some() {
                    pages::set_cover(&mut vault.conn, &page.id, Some(c))?;
                }
            }
            pages::get(&vault.conn, &page.id)
        };
        // Pas de page vide laissée derrière un échec.
        fill(vault).inspect_err(|_| {
            let _ = pages::purge(&vault.conn, &page.id);
        })
    }
}
