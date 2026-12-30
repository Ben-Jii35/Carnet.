//! Mot de passe commun du coffre, et notes de tâche verrouillées.
//!
//! Un seul mot de passe pour tout le coffre, choisi dans les Paramètres ou au premier verrouillage. Il
//! ouvre aussi les pages, bases et dossiers de [`crate::shared_lock`]. Comme pour une page
//! ([`crate::locked`]), il ne chiffre pas les notes : il protège une clé aléatoire. Le changer ne
//! touche donc pas aux notes. La clé ouverte vit dans le même trousseau que celles des pages, sous
//! [`KEY_ID`] : « Tout reverrouiller » et le délai d'inactivité valent aussi pour elle.

use crate::agenda::{self, Task};
use crate::crypto::{self, KdfParams, Key, SALT_LEN};
use crate::error::{AppError, Result};
use crate::locked::check_password;
use crate::util::now_ms;
use crate::vault::Vault;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

/// Entrée du trousseau et de la liste des éléments déverrouillés.
pub const KEY_ID: &str = "task-notes";
const SETTING: &str = "noteLock";
const KEY_AAD: &[u8] = b"carnet:key:task-notes";

/// Clé des notes, chiffrée par le mot de passe.
#[derive(Serialize, Deserialize)]
struct Protection {
    m: u32,
    t: u32,
    p: u32,
    salt: String,
    key: String,
    hint: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// Un mot de passe est défini.
    pub defined: bool,
    pub hint: Option<String>,
    /// Tâches dont les notes sont verrouillées.
    pub locked: usize,
    /// Pages, bases et dossiers verrouillés par ce mot de passe.
    pub pages: usize,
}

fn bad_data<E>(_: E) -> AppError {
    AppError::Invalid("Réglage des notes verrouillées illisible".into())
}

fn load(conn: &Connection) -> Result<Option<Protection>> {
    let json: Option<String> = conn.query_row("SELECT value FROM settings WHERE key = ?1", [SETTING], |r| r.get(0)).optional()?;
    json.map(|j| serde_json::from_str(&j).map_err(bad_data)).transpose()
}

fn require(conn: &Connection) -> Result<Protection> {
    load(conn)?.ok_or_else(|| AppError::Invalid("Aucun mot de passe commun n'est défini (Paramètres → Pages verrouillées)".into()))
}

/// Clé des notes si le mot de passe est le bon.
fn open_key(p: &Protection, password: &str) -> Result<Key> {
    let salt = hex::decode(&p.salt).map_err(bad_data)?;
    let kek = crypto::derive(password, &salt, KdfParams { m_cost_kib: p.m, t_cost: p.t, p_cost: p.p })?;
    crypto::unwrap_key(&kek, &hex::decode(&p.key).map_err(bad_data)?, KEY_AAD)
}

fn key(vault: &mut Vault) -> Result<Key> {
    vault.keys.get(KEY_ID).ok_or_else(|| AppError::Invalid("Notes verrouillées : entre d'abord le mot de passe".into()))
}

fn aad(task_id: &str) -> Vec<u8> {
    format!("carnet:task-notes:{task_id}").into_bytes()
}

fn secret(conn: &Connection, id: &str) -> Result<Option<Vec<u8>>> {
    conn.query_row("SELECT notes_secret FROM tasks WHERE id = ?1", [id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| AppError::NotFound("tâche".into()))
}

fn decrypt(key: &Key, id: &str, blob: &[u8]) -> Result<String> {
    let plain = crypto::open(key, blob, &aad(id))?;
    String::from_utf8(plain.to_vec()).map_err(|_| AppError::Invalid("Notes illisibles".into()))
}

pub fn status(conn: &Connection) -> Result<Status> {
    let p = load(conn)?;
    let locked: i64 = conn.query_row("SELECT COUNT(*) FROM tasks WHERE notes_secret IS NOT NULL", [], |r| r.get(0))?;
    let pages: i64 = conn.query_row("SELECT COUNT(*) FROM pages WHERE is_locked = ?1", [crate::locked::SHARED], |r| r.get(0))?;
    Ok(Status { defined: p.is_some(), hint: p.and_then(|p| p.hint), locked: locked as usize, pages: pages as usize })
}

/// Définit le mot de passe, ou le change si `old` ouvre l'ancien. Les notes restent ouvertes pour la session.
pub fn set_password(vault: &mut Vault, old: Option<&str>, new: &str, hint: Option<&str>, kdf: KdfParams) -> Result<()> {
    check_password(new)?;
    let notes_key = match load(&vault.conn)? {
        Some(p) => open_key(&p, old.unwrap_or(""))?,
        None => Key::random(),
    };
    let salt = crypto::random_bytes(SALT_LEN);
    let kek = crypto::derive(new, &salt, kdf)?;
    let p = Protection {
        m: kdf.m_cost_kib,
        t: kdf.t_cost,
        p: kdf.p_cost,
        salt: hex::encode(&salt),
        key: hex::encode(crypto::wrap_key(&kek, &notes_key, KEY_AAD)?),
        hint: hint.map(str::trim).filter(|h| !h.is_empty()).map(Into::into),
    };
    vault.conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![SETTING, serde_json::to_string(&p)?],
    )?;
    vault.keys.insert(KEY_ID, notes_key);
    Ok(())
}

pub fn unlock(vault: &mut Vault, password: &str) -> Result<()> {
    let k = open_key(&require(&vault.conn)?, password)?;
    vault.keys.insert(KEY_ID, k);
    // Ce qui a pu arriver dans un dossier verrouillé pendant qu'il était fermé.
    crate::shared_lock::settle(vault)
}

/// Retire le mot de passe : pages et notes verrouillées reviennent en clair. Interrompu, il reste en
/// place et ouvre toujours ce qui n'a pas encore été déchiffré.
pub fn remove_password(vault: &mut Vault, password: &str) -> Result<()> {
    let k = open_key(&require(&vault.conn)?, password)?;
    vault.keys.insert(KEY_ID, k.clone());
    crate::shared_lock::release_all(vault)?;
    let tx = vault.conn.transaction()?;
    let rows: Vec<(String, Vec<u8>)> = {
        let mut st = tx.prepare("SELECT id, notes_secret FROM tasks WHERE notes_secret IS NOT NULL")?;
        let v = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        v
    };
    for (id, blob) in &rows {
        tx.execute("UPDATE tasks SET notes = ?2, notes_secret = NULL WHERE id = ?1", params![id, decrypt(&k, id, blob)?])?;
    }
    tx.execute("DELETE FROM settings WHERE key = ?1", [SETTING])?;
    tx.commit()?;
    vault.keys.remove(KEY_ID);
    Ok(())
}

/// Verrouille les notes d'une tâche, ou les remet en clair. Demande que les notes soient ouvertes.
pub fn set_locked(vault: &mut Vault, id: &str, locked: bool) -> Result<Task> {
    require(&vault.conn)?;
    let k = key(vault)?;
    match (secret(&vault.conn, id)?, locked) {
        (None, true) => {
            let notes = agenda::task_get(&vault.conn, id)?.notes;
            let blob = crypto::seal(&k, notes.as_bytes(), &aad(id))?;
            vault.conn.execute("UPDATE tasks SET notes = '', notes_secret = ?2, updated_at = ?3 WHERE id = ?1", params![id, blob, now_ms()])?;
            // L'ancien texte ne doit pas rester dans le journal de la base.
            crate::db::scrub(&vault.conn)?;
        }
        (Some(blob), false) => {
            let notes = decrypt(&k, id, &blob)?;
            vault.conn.execute("UPDATE tasks SET notes = ?2, notes_secret = NULL, updated_at = ?3 WHERE id = ?1", params![id, notes, now_ms()])?;
        }
        _ => {}
    }
    agenda::task_get(&vault.conn, id)
}

pub fn read(vault: &mut Vault, id: &str) -> Result<String> {
    let k = key(vault)?;
    match secret(&vault.conn, id)? {
        Some(blob) => decrypt(&k, id, &blob),
        None => Ok(agenda::task_get(&vault.conn, id)?.notes),
    }
}

/// Enregistre les notes d'une tâche verrouillée. Refuse une tâche dont les notes sont en clair.
pub fn write(vault: &mut Vault, id: &str, notes: &str) -> Result<()> {
    let k = key(vault)?;
    if secret(&vault.conn, id)?.is_none() {
        return Err(AppError::Invalid("Les notes de cette tâche ne sont pas verrouillées".into()));
    }
    vault.conn.execute(
        "UPDATE tasks SET notes_secret = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, crypto::seal(&k, notes.as_bytes(), &aad(id))?, now_ms()],
    )?;
    Ok(())
}
