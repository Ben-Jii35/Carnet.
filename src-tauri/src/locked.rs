//! Pages verrouillées : contenu et fichiers chiffrés au repos.
//!
//! Une page verrouillée stocke dans `page_content` un unique bloc chiffré
//! (format `encrypted`) contenant le format d'origine et le document. Aucune donnée
//! dérivée n'est conservée en clair : ni texte indexé, ni liens, ni références de
//! fichiers. Ses images et pièces jointes sont copiées chiffrées dans
//! `files/attachments/<id>.bin` (table `locked_files`).
//!
//! Le titre et l'icône restent visibles dans l'arborescence (affichés dans
//! l'avertissement à l'utilisateur).
//!
//! Une page a son propre mot de passe, ou le mot de passe commun du coffre
//! ([`crate::shared_lock`]) : sa clé est alors protégée par la clé commune.
//!
//! Les clés déverrouillées ne vivent qu'en mémoire ([`KeyRing`]) et sont effacées
//! au verrouillage, à l'expiration du délai d'inactivité ou à la fermeture du coffre.

use crate::crypto::{self, KdfParams, Key, DEFAULT_KDF, SALT_LEN};
use crate::error::{AppError, Result};
use crate::files::{self, FileInfo};
use crate::pages::{self, PageContent, PageMeta};
use crate::shared_lock;
use crate::task_notes::KEY_ID as COMMON;
use crate::util::now_ms;
use crate::vault::Vault;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use std::collections::{BTreeSet, HashMap};
use std::path::PathBuf;
use std::time::{Duration, Instant};

pub const FORMAT_ENCRYPTED: &str = "encrypted";
pub const LOCKED_FILE_PREFIX: &str = "enc-";
pub const MIN_PASSWORD_LEN: usize = 8;
/// Valeur de `pages.is_locked` sous le mot de passe commun.
pub const SHARED: i64 = 2;

/// Clés des pages actuellement déverrouillées.
#[derive(Default)]
pub struct KeyRing {
    keys: HashMap<String, (Key, Instant)>,
}

impl KeyRing {
    pub fn get(&mut self, page_id: &str) -> Option<Key> {
        self.keys.get_mut(page_id).map(|(k, t)| {
            *t = Instant::now();
            k.clone()
        })
    }
    pub fn insert(&mut self, page_id: &str, key: Key) {
        self.keys.insert(page_id.to_string(), (key, Instant::now()));
    }
    pub fn remove(&mut self, page_id: &str) {
        self.keys.remove(page_id);
    }
    pub fn clear(&mut self) {
        self.keys.clear();
    }
    pub fn unlocked(&self) -> Vec<String> {
        let mut v: Vec<String> = self.keys.keys().cloned().collect();
        v.sort();
        v
    }
    /// Retire les clés inutilisées depuis `idle`. Renvoie les pages reverrouillées.
    pub fn expire(&mut self, idle: Duration) -> Vec<String> {
        let gone: Vec<String> = self.keys.iter().filter(|(_, (_, t))| t.elapsed() >= idle).map(|(k, _)| k.clone()).collect();
        for g in &gone {
            self.keys.remove(g);
        }
        gone
    }
}

fn aad(role: &str, id: &str) -> Vec<u8> {
    format!("carnet:{role}:{id}").into_bytes()
}

fn locked_file_path(vault: &Vault, id: &str) -> PathBuf {
    vault.files_dir().join("attachments").join(format!("{id}.bin"))
}

pub fn is_locked_file_id(id: &str) -> bool {
    id.starts_with(LOCKED_FILE_PREFIX)
        && id.len() == LOCKED_FILE_PREFIX.len() + 32
        && id[LOCKED_FILE_PREFIX.len()..].chars().all(|c| c.is_ascii_hexdigit())
}

pub fn hint(conn: &Connection, page_id: &str) -> Result<Option<String>> {
    Ok(conn
        .query_row("SELECT hint FROM page_keys WHERE page_id = ?1", [page_id], |r| r.get::<_, Option<String>>(0))
        .optional()?
        .flatten())
}

pub(crate) fn check_password(p: &str) -> Result<()> {
    if p.chars().count() < MIN_PASSWORD_LEN {
        return Err(AppError::Invalid(format!("Le mot de passe doit faire au moins {MIN_PASSWORD_LEN} caractères")));
    }
    Ok(())
}

/// Remplace dans tout le document les chaînes égales à une clé de `map`.
fn replace_ids(v: &mut Value, map: &HashMap<String, String>) {
    match v {
        Value::String(s) => {
            if let Some(n) = map.get(s.as_str()) {
                *s = n.clone();
            }
        }
        Value::Array(a) => a.iter_mut().for_each(|x| replace_ids(x, map)),
        Value::Object(o) => o.values_mut().for_each(|x| replace_ids(x, map)),
        _ => {}
    }
}

fn collect_locked_ids(v: &Value, out: &mut BTreeSet<String>) {
    match v {
        Value::String(s) if is_locked_file_id(s) => {
            out.insert(s.clone());
        }
        Value::Array(a) => a.iter().for_each(|x| collect_locked_ids(x, out)),
        Value::Object(o) => o.values().for_each(|x| collect_locked_ids(x, out)),
        _ => {}
    }
}

// ---------- Fichiers chiffrés ----------

/// Contenu clair d'un fichier chiffré : en-tête JSON (type, nom) puis octets.
fn pack_file(mime: &str, name: &str, bytes: &[u8]) -> Result<Vec<u8>> {
    let head = serde_json::to_vec(&serde_json::json!({ "mime": mime, "name": name }))?;
    let mut out = Vec::with_capacity(4 + head.len() + bytes.len());
    out.extend_from_slice(&(head.len() as u32).to_le_bytes());
    out.extend_from_slice(&head);
    out.extend_from_slice(bytes);
    Ok(out)
}

pub struct DecryptedFile {
    pub mime: String,
    pub name: String,
    pub bytes: Vec<u8>,
}

fn unpack_file(plain: &[u8]) -> Result<DecryptedFile> {
    let bad = || AppError::Invalid("Fichier chiffré illisible".into());
    if plain.len() < 4 {
        return Err(bad());
    }
    let n = u32::from_le_bytes(plain[..4].try_into().map_err(|_| bad())?) as usize;
    let head: Value = serde_json::from_slice(plain.get(4..4 + n).ok_or_else(bad)?)?;
    Ok(DecryptedFile {
        mime: head["mime"].as_str().unwrap_or("application/octet-stream").to_string(),
        name: head["name"].as_str().unwrap_or("fichier").to_string(),
        bytes: plain[4 + n..].to_vec(),
    })
}

fn write_locked_file(vault: &Vault, page_id: &str, key: &Key, mime: &str, name: &str, bytes: &[u8]) -> Result<String> {
    let id = format!("{LOCKED_FILE_PREFIX}{}", uuid::Uuid::new_v4().simple());
    let blob = crypto::seal(key, &pack_file(mime, name, bytes)?, &aad("file", &id))?;
    let path = locked_file_path(vault, &id);
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, &blob)?;
    std::fs::rename(&tmp, &path)?;
    vault.conn.execute(
        "INSERT INTO locked_files (id, page_id, size, created_at, orphaned_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        params![id, page_id, blob.len() as i64, now_ms()],
    )?;
    Ok(id)
}

/// Importe un fichier dans une page verrouillée (déverrouillée en ce moment).
pub fn import_file(vault: &mut Vault, page_id: &str, name: &str, bytes: &[u8]) -> Result<FileInfo> {
    if bytes.is_empty() {
        return Err(AppError::Invalid("Fichier vide".into()));
    }
    let key = key_for(vault, page_id)?;
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    let mime = files::mime_for_ext(&ext);
    let id = write_locked_file(vault, page_id, &key, mime, name, bytes)?;
    Ok(FileInfo {
        id,
        category: "attachments".into(),
        ext,
        mime: mime.into(),
        size: bytes.len() as i64,
        original_name: Some(name.to_string()),
        orphaned_at: None,
    })
}

/// Lit et déchiffre un fichier d'une page déverrouillée.
pub fn read_file(vault: &mut Vault, id: &str) -> Result<DecryptedFile> {
    if !is_locked_file_id(id) {
        return Err(AppError::NotFound(id.into()));
    }
    let page_id: String = vault
        .conn
        .query_row("SELECT page_id FROM locked_files WHERE id = ?1", [id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| AppError::NotFound(id.into()))?;
    let key = key_for(vault, &page_id)?;
    let blob = std::fs::read(locked_file_path(vault, id))?;
    let plain = crypto::open(&key, &blob, &aad("file", id))?;
    unpack_file(&plain)
}

// ---------- Contenu ----------

pub(crate) fn key_for(vault: &mut Vault, page_id: &str) -> Result<Key> {
    let closed = || AppError::Invalid("Page verrouillée : déverrouille-la d'abord".into());
    let wrapped: Option<Vec<u8>> = vault
        .conn
        .query_row(
            "SELECT k.wrapped_key FROM page_keys k JOIN pages p ON p.id = k.page_id WHERE p.id = ?1 AND p.is_locked = ?2",
            params![page_id, SHARED],
            |r| r.get(0),
        )
        .optional()?;
    match wrapped {
        // La clé commune est la seule gardée en mémoire : la refermer referme toutes ses pages.
        Some(w) => crypto::unwrap_key(&vault.keys.get(COMMON).ok_or_else(closed)?, &w, &aad("shared-key", page_id)),
        None => vault.keys.get(page_id).ok_or_else(closed),
    }
}

/// Ce qui protège la clé d'une page.
pub(crate) enum By<'a> {
    Password { password: &'a str, hint: Option<&'a str>, kdf: KdfParams },
    /// Le mot de passe commun, déjà entré.
    Common,
}

fn encrypt_content(key: &Key, page_id: &str, format: &str, doc: &Value) -> Result<Vec<u8>> {
    let inner = serde_json::to_vec(&serde_json::json!({ "format": format, "doc": doc }))?;
    crypto::seal(key, &inner, &aad("content", page_id))
}

fn decrypt_content(key: &Key, page_id: &str, blob: &[u8]) -> Result<(String, Value)> {
    let plain = crypto::open(key, blob, &aad("content", page_id))?;
    let v: Value = serde_json::from_slice(&plain)?;
    let format = v["format"].as_str().unwrap_or(pages::FORMAT_TIPTAP).to_string();
    Ok((format, v["doc"].clone()))
}

fn raw_content(conn: &Connection, id: &str) -> Result<(String, Vec<u8>)> {
    conn.query_row("SELECT format, data FROM page_content WHERE page_id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("contenu de la page {id}")))
}

/// Contenu déchiffré d'une page verrouillée et déverrouillée.
pub fn get_content(vault: &mut Vault, id: &str) -> Result<PageContent> {
    let (format, blob) = raw_content(&vault.conn, id)?;
    // Un dossier ou une base verrouillés n'ont pas de contenu à eux.
    if format != FORMAT_ENCRYPTED && shared_lock::is_open(vault, id) {
        return pages::get_content(&vault.conn, id);
    }
    let key = key_for(vault, id)?;
    let (format, data) = decrypt_content(&key, id, &blob)?;
    Ok(PageContent { page_id: id.into(), format, data })
}

/// Enregistre le contenu d'une page verrouillée (chiffré, sans données dérivées).
pub fn save_content(vault: &mut Vault, id: &str, doc: &Value) -> Result<()> {
    let key = key_for(vault, id)?;
    let page = pages::get(&vault.conn, id)?;
    let format = pages::format_for_kind(&page.kind);
    pages::validate(format, doc)?;
    let blob = encrypt_content(&key, id, format, doc)?;
    let tx = vault.conn.transaction()?;
    tx.execute(
        "UPDATE page_content SET format = ?2, data = ?3, text = '' WHERE page_id = ?1",
        params![id, FORMAT_ENCRYPTED, blob],
    )?;
    tx.execute("UPDATE pages SET updated_at = ?2 WHERE id = ?1", params![id, now_ms()])?;
    let mut used = BTreeSet::new();
    collect_locked_ids(doc, &mut used);
    collect_locked_ids(&shared_lock::read_values(&tx, &key, id)?, &mut used);
    mark_files(&tx, id, &used)?;
    tx.commit()?;
    Ok(())
}

/// Les colonnes d'une fiche verrouillée ont changé : recompte ses fichiers chiffrés.
pub(crate) fn recount_files(conn: &Connection, key: &Key, id: &str) -> Result<()> {
    let (_, blob) = raw_content(conn, id)?;
    let mut used = BTreeSet::new();
    collect_locked_ids(&decrypt_content(key, id, &blob)?.1, &mut used);
    collect_locked_ids(&shared_lock::read_values(conn, key, id)?, &mut used);
    mark_files(conn, id, &used)
}

/// Fichiers chiffrés : orphelins tant que la page ne les utilise plus
/// (supprimés au vidage de la corbeille, comme les fichiers ordinaires).
fn mark_files(tx: &Connection, id: &str, used: &BTreeSet<String>) -> Result<()> {
    let now = now_ms();
    let mut stmt = tx.prepare("SELECT id FROM locked_files WHERE page_id = ?1")?;
    let all: Vec<String> = stmt.query_map([id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    drop(stmt);
    for f in all {
        if used.contains(&f) {
            tx.execute("UPDATE locked_files SET orphaned_at = NULL WHERE id = ?1", [&f])?;
        } else {
            tx.execute("UPDATE locked_files SET orphaned_at = COALESCE(orphaned_at, ?2) WHERE id = ?1", params![f, now])?;
        }
    }
    Ok(())
}

// ---------- Verrouiller / déverrouiller ----------

/// Verrouille une page avec son propre mot de passe : chiffre son contenu et ses fichiers. La page
/// reste déverrouillée pour la session en cours.
pub fn enable(vault: &mut Vault, id: &str, password: &str, hint: Option<&str>, kdf: KdfParams) -> Result<PageMeta> {
    check_password(password)?;
    let page = pages::get(&vault.conn, id)?;
    if page.is_locked {
        return Err(AppError::Invalid("Cette page est déjà verrouillée".into()));
    }
    if page.kind == "folder" || page.kind == "database" {
        return Err(AppError::Invalid("Un dossier ou une base se verrouille avec le mot de passe commun".into()));
    }
    let plain = encrypt_page(vault, &page, By::Password { password, hint, kdf })?;
    wipe(vault, &plain)?;
    pages::get(&vault.conn, id)
}

/// Chiffre une page et ses fichiers. Renvoie ses anciens fichiers en clair, à effacer avec [`wipe`].
pub(crate) fn encrypt_page(vault: &mut Vault, page: &PageMeta, by: By) -> Result<BTreeSet<String>> {
    let id = page.id.as_str();
    let content = pages::get_content(&vault.conn, id)?;
    let mut doc = content.data;
    let page_key = Key::random();
    // Une fiche d'une base verrouillée cache aussi ses colonnes.
    let mut values = shared_lock::hides_values(&vault.conn, page)?.then(|| shared_lock::plain_values(&vault.conn, id)).transpose()?;

    // Fichiers en clair de la page → copies chiffrées (les originaux deviennent orphelins).
    let mut plain_ids = pages::derive(&content.format, &doc).file_ids;
    if values.is_some() {
        plain_ids.extend(crate::databases::value_files(&vault.conn, id)?);
    }
    let mut map = HashMap::new();
    for fid in &plain_ids {
        let Some(info) = files::get(&vault.conn, fid)? else { continue };
        let Ok(bytes) = std::fs::read(files::file_path(&vault.files_dir(), &info)) else { continue };
        let name = info.original_name.clone().unwrap_or_else(|| format!("fichier.{}", info.ext));
        let enc = write_locked_file(vault, id, &page_key, &info.mime, &name, &bytes)?;
        map.insert(fid.clone(), enc);
    }
    replace_ids(&mut doc, &map);
    if let Some(v) = &mut values {
        replace_ids(v, &map);
    }

    let (state, kdf, salt, wrapped, hint) = match by {
        By::Password { password, hint, kdf } => {
            let salt = crypto::random_bytes(SALT_LEN);
            let kek = crypto::derive(password, &salt, kdf)?;
            (1, kdf, salt, crypto::wrap_key(&kek, &page_key, &aad("key", id))?, hint.filter(|h| !h.trim().is_empty()))
        }
        By::Common => (SHARED, NO_KDF, vec![], wrap_shared(vault, id, &page_key)?, None),
    };
    let blob = encrypt_content(&page_key, id, &content.format, &doc)?;
    let now = now_ms();
    let tx = vault.conn.transaction()?;
    tx.execute(
        "INSERT INTO page_keys (page_id, kdf, m_cost, t_cost, p_cost, salt, wrapped_key, hint, created_at, updated_at)
         VALUES (?1, 'argon2id', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
        params![id, kdf.m_cost_kib, kdf.t_cost, kdf.p_cost, salt, wrapped, hint, now],
    )?;
    tx.execute(
        "UPDATE page_content SET format = ?2, data = ?3, text = '' WHERE page_id = ?1",
        params![id, FORMAT_ENCRYPTED, blob],
    )?;
    tx.execute("UPDATE pages SET is_locked = ?3, cover_file = NULL, updated_at = ?2 WHERE id = ?1", params![id, now, state])?;
    if let Some(v) = &values {
        shared_lock::write_values(&tx, &page_key, id, v)?;
        tx.execute("DELETE FROM db_values WHERE page_id = ?1", [id])?;
    }
    tx.execute("UPDATE locked_files SET orphaned_at = NULL WHERE page_id = ?1", [id])?;
    tx.execute("DELETE FROM pages_fts WHERE rowid = (SELECT rowid FROM pages WHERE id = ?1)", [id])?;
    tx.execute("INSERT INTO pages_fts (rowid, title, text, page_id) VALUES ((SELECT rowid FROM pages WHERE id = ?2), ?1, '', ?2)", params![page.title, id])?;
    tx.execute("DELETE FROM page_links WHERE source_id = ?1", [id])?;
    files::set_page_refs(&tx, id, &BTreeSet::new())?;
    // Les images de l'historique effacé partent aussi : rien de la page ne reste en clair.
    plain_ids.extend(crate::versions::used_files(&tx, Some(id))?);
    crate::versions::purge(&tx, id)?;
    // Une conversation avec l'assistant peut citer la page.
    tx.execute("DELETE FROM ai_chats WHERE page_id = ?1", [id])?;
    tx.commit()?;
    if state != SHARED {
        vault.keys.insert(id, page_key);
    }
    Ok(plain_ids)
}

/// Chiffre les colonnes d'une fiche déjà verrouillée, dont la base vient de l'être.
/// Renvoie leurs anciens fichiers en clair.
pub(crate) fn hide_columns(vault: &mut Vault, id: &str) -> Result<BTreeSet<String>> {
    let key = key_for(vault, id)?;
    let mut values = shared_lock::plain_values(&vault.conn, id)?;
    let plain = crate::databases::value_files(&vault.conn, id)?;
    let mut map = HashMap::new();
    for fid in &plain {
        let Some(info) = files::get(&vault.conn, fid)? else { continue };
        let Ok(bytes) = std::fs::read(files::file_path(&vault.files_dir(), &info)) else { continue };
        let name = info.original_name.clone().unwrap_or_else(|| format!("fichier.{}", info.ext));
        map.insert(fid.clone(), write_locked_file(vault, id, &key, &info.mime, &name, &bytes)?);
    }
    replace_ids(&mut values, &map);
    let tx = vault.conn.transaction()?;
    // Colonnes déjà chiffrées d'un passage précédent dans une base verrouillée.
    let mut all = shared_lock::read_values(&tx, &key, id)?;
    if let (Some(a), Value::Object(v)) = (all.as_object_mut(), values) {
        a.extend(v);
    }
    shared_lock::write_values(&tx, &key, id, &all)?;
    tx.execute("DELETE FROM db_values WHERE page_id = ?1", [id])?;
    recount_files(&tx, &key, id)?;
    files::set_page_refs(&tx, id, &BTreeSet::new())?;
    crate::search::index_props(&tx, id)?;
    tx.commit()?;
    Ok(plain)
}

/// Paramètres sans objet : la clé commune n'est pas dérivée page par page.
const NO_KDF: KdfParams = KdfParams { m_cost_kib: 0, t_cost: 0, p_cost: 0 };

fn wrap_shared(vault: &mut Vault, id: &str, page_key: &Key) -> Result<Vec<u8>> {
    let common = vault.keys.get(COMMON).ok_or_else(shared_lock::closed)?;
    crypto::wrap_key(&common, page_key, &aad("shared-key", id))
}

/// Les originaux en clair qui ne servent à aucune autre page sont effacés tout de
/// suite (sans attendre le vidage de la corbeille), avec les traces laissées dans la base.
pub(crate) fn wipe(vault: &Vault, plain_ids: &BTreeSet<String>) -> Result<()> {
    if !plain_ids.is_empty() {
        let in_versions = crate::versions::used_files(&vault.conn, None)?;
        for fid in plain_ids {
            if files::ref_count(&vault.conn, fid)? == 0 && !in_versions.contains(fid) {
                if let Some(info) = files::get(&vault.conn, fid)? {
                    let _ = std::fs::remove_file(files::file_path(&vault.files_dir(), &info));
                    vault.conn.execute("DELETE FROM files WHERE id = ?1", [fid])?;
                }
            }
        }
    }
    crate::db::scrub(&vault.conn)
}

/// Passe une page ouverte de son propre mot de passe au mot de passe commun. Rien n'est rechiffré.
pub(crate) fn share(vault: &mut Vault, id: &str) -> Result<()> {
    let key = key_for(vault, id)?;
    let wrapped = wrap_shared(vault, id, &key)?;
    let tx = vault.conn.transaction()?;
    tx.execute(
        "UPDATE page_keys SET salt = x'', wrapped_key = ?2, m_cost = 0, t_cost = 0, p_cost = 0, hint = NULL, updated_at = ?3 WHERE page_id = ?1",
        params![id, wrapped, now_ms()],
    )?;
    tx.execute("UPDATE pages SET is_locked = ?2 WHERE id = ?1", params![id, SHARED])?;
    tx.commit()?;
    vault.keys.remove(id);
    Ok(())
}

fn kek_for(conn: &Connection, id: &str, password: &str) -> Result<(Key, Vec<u8>)> {
    let (m, t, p, salt, wrapped): (u32, u32, u32, Vec<u8>, Vec<u8>) = conn
        .query_row(
            "SELECT m_cost, t_cost, p_cost, salt, wrapped_key FROM page_keys WHERE page_id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::Invalid("Cette page n'est pas verrouillée".into()))?;
    let kek = crypto::derive(password, &salt, KdfParams { m_cost_kib: m, t_cost: t, p_cost: p })?;
    Ok((kek, wrapped))
}

/// Vérifie le mot de passe et garde la clé de page en mémoire.
pub fn unlock(vault: &mut Vault, id: &str, password: &str) -> Result<()> {
    let (kek, wrapped) = kek_for(&vault.conn, id, password)?;
    let key = crypto::unwrap_key(&kek, &wrapped, &aad("key", id))?;
    vault.keys.insert(id, key);
    Ok(())
}

pub fn change_password(vault: &mut Vault, id: &str, old: &str, new: &str, hint: Option<&str>) -> Result<()> {
    check_password(new)?;
    let (kek, wrapped) = kek_for(&vault.conn, id, old)?;
    let key = crypto::unwrap_key(&kek, &wrapped, &aad("key", id))?;
    let salt = crypto::random_bytes(SALT_LEN);
    let kdf = DEFAULT_KDF;
    let new_kek = crypto::derive(new, &salt, kdf)?;
    let rewrapped = crypto::wrap_key(&new_kek, &key, &aad("key", id))?;
    vault.conn.execute(
        "UPDATE page_keys SET salt = ?2, wrapped_key = ?3, m_cost = ?4, t_cost = ?5, p_cost = ?6, hint = ?7, updated_at = ?8
         WHERE page_id = ?1",
        params![id, salt, rewrapped, kdf.m_cost_kib, kdf.t_cost, kdf.p_cost, hint.filter(|h| !h.trim().is_empty()), now_ms()],
    )?;
    vault.keys.insert(id, key);
    Ok(())
}

/// Retire le verrou : remet le contenu et les fichiers en clair (mot de passe exigé).
pub fn disable(vault: &mut Vault, id: &str, password: &str) -> Result<PageMeta> {
    unlock(vault, id, password)?;
    decrypt_page(vault, id)
}

/// Remet en clair une page ouverte, avec ses fichiers et ses colonnes.
pub(crate) fn decrypt_page(vault: &mut Vault, id: &str) -> Result<PageMeta> {
    let key = key_for(vault, id)?;
    let (_, blob) = raw_content(&vault.conn, id)?;
    let (_, mut doc) = decrypt_content(&key, id, &blob)?;
    let mut values = shared_lock::read_values(&vault.conn, &key, id)?;
    let mut used = BTreeSet::new();
    collect_locked_ids(&doc, &mut used);
    collect_locked_ids(&values, &mut used);
    let mut map = HashMap::new();
    for enc in &used {
        let Ok(f) = read_file(vault, enc) else { continue };
        let info = files::import_bytes(vault, &f.name, &f.bytes)?;
        map.insert(enc.clone(), info.id);
    }
    replace_ids(&mut doc, &map);
    replace_ids(&mut values, &map);
    let enc_files: Vec<String> = {
        let mut stmt = vault.conn.prepare("SELECT id FROM locked_files WHERE page_id = ?1")?;
        let v = stmt.query_map([id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        v
    };
    // Tout ou rien : le contenu en clair est écrit dans la même transaction que la
    // suppression de la clé, sinon une panne pourrait rendre la page illisible.
    {
        let tx = vault.conn.transaction()?;
        tx.execute("UPDATE pages SET is_locked = 0 WHERE id = ?1", [id])?;
        let page = pages::get(&tx, id)?;
        shared_lock::show_values(&tx, id, &values)?;
        pages::write_content(&tx, &page, &doc)?;
        tx.execute("DELETE FROM page_keys WHERE page_id = ?1", [id])?;
        tx.execute("DELETE FROM locked_files WHERE page_id = ?1", [id])?;
        tx.commit()?;
    }
    for f in enc_files {
        let _ = std::fs::remove_file(locked_file_path(vault, &f));
    }
    vault.keys.remove(id);
    pages::get(&vault.conn, id)
}

/// Supprime les fichiers chiffrés orphelins (et ceux des pages supprimées).
pub fn purge_orphans(vault: &Vault) -> Result<usize> {
    let mut stmt = vault.conn.prepare("SELECT id FROM locked_files WHERE orphaned_at IS NOT NULL")?;
    let ids: Vec<String> = stmt.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    drop(stmt);
    for id in &ids {
        match std::fs::remove_file(locked_file_path(vault, id)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
        vault.conn.execute("DELETE FROM locked_files WHERE id = ?1", [id])?;
    }
    // Fichiers chiffrés sur le disque dont la ligne a disparu (page supprimée).
    let mut removed = ids.len();
    if let Ok(entries) = std::fs::read_dir(vault.files_dir().join("attachments")) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let Some(stem) = name.strip_suffix(".bin") else { continue };
            if !is_locked_file_id(stem) {
                continue;
            }
            let known: bool = vault
                .conn
                .query_row("SELECT 1 FROM locked_files WHERE id = ?1", [stem], |_| Ok(true))
                .optional()?
                .unwrap_or(false);
            if !known {
                std::fs::remove_file(e.path())?;
                removed += 1;
            }
        }
    }
    Ok(removed)
}

/// Fichiers chiffrés attendus sur le disque (pour l'analyse de nettoyage).
pub fn known_paths(vault: &Vault) -> Result<Vec<PathBuf>> {
    let mut stmt = vault.conn.prepare("SELECT id FROM locked_files")?;
    let ids: Vec<String> = stmt.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    Ok(ids.iter().map(|i| locked_file_path(vault, i)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keyring_expires_idle_keys() {
        let mut r = KeyRing::default();
        r.insert("a", Key::random());
        assert_eq!(r.unlocked(), vec!["a".to_string()]);
        assert!(r.expire(Duration::from_secs(3600)).is_empty());
        assert_eq!(r.expire(Duration::ZERO), vec!["a".to_string()]);
        assert!(r.get("a").is_none());
    }

    #[test]
    fn locked_file_ids_are_strict() {
        assert!(is_locked_file_id("enc-0123456789abcdef0123456789abcdef"));
        assert!(!is_locked_file_id("enc-../../etc/passwd"));
        assert!(!is_locked_file_id("0123456789abcdef0123456789abcdef"));
    }
}
