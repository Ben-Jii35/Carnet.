//! Sauvegardes protégées par mot de passe.
//!
//! L'archive ZIP est chiffrée par blocs avec une **clé de sauvegarde** aléatoire
//! (XChaCha20-Poly1305). Cette clé est écrite en tête du fichier, elle-même chiffrée par le mot
//! de passe (Argon2id) : le fichier et le mot de passe suffisent pour restaurer, sur n'importe
//! quel ordinateur.
//!
//! La clé est aussi gardée dans `vault.json`, à côté des notes en clair, pour que les
//! sauvegardes automatiques n'aient rien à demander. Le mot de passe protège donc les copies
//! rangées ailleurs (clé USB, cloud), pas le coffre lui-même.
//!
//! Format : [`MAGIC`], longueur de l'en-tête (u32 LE), en-tête JSON, puis des blocs
//! `longueur (u32 LE) || nonce || chiffré`. Chaque bloc est lié à l'en-tête, à son rang et au
//! fait d'être ou non le dernier : un fichier coupé, mélangé ou modifié est refusé.

use crate::crypto::{self, KdfParams, Key};
use crate::error::{AppError, Result};
use crate::locked::check_password;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::Path;

/// Extension des sauvegardes protégées (les autres restent des `.zip`).
pub const EXTENSION: &str = "carnet";
const MAGIC: &[u8; 16] = b"CARNET-BACKUP-1\n";
const BLOCK: usize = 1024 * 1024;
const KEY_AAD: &[u8] = b"carnet-backup-key";
const MAX_HEADER: usize = 64 * 1024;

/// En-tête d'une archive : de quoi retrouver la clé avec le mot de passe.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Header {
    m_cost_kib: u32,
    t_cost: u32,
    p_cost: u32,
    salt: String,
    wrapped_key: String,
}

/// Protection en place dans un coffre (`vault.json`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Protection {
    pub header: Header,
    key: String,
}

fn damaged() -> AppError {
    AppError::Invalid("Sauvegarde abîmée ou incomplète".into())
}

fn unhex(s: &str) -> Result<Vec<u8>> {
    hex::decode(s).map_err(|_| damaged())
}

impl Protection {
    pub fn new(password: &str, p: KdfParams) -> Result<Self> {
        check_password(password)?;
        let salt = crypto::random_bytes(crypto::SALT_LEN);
        let key = Key::random();
        let wrapped = crypto::wrap_key(&crypto::derive(password, &salt, p)?, &key, KEY_AAD)?;
        Ok(Self {
            header: Header {
                m_cost_kib: p.m_cost_kib,
                t_cost: p.t_cost,
                p_cost: p.p_cost,
                salt: hex::encode(salt),
                wrapped_key: hex::encode(wrapped),
            },
            key: hex::encode(key.bytes()),
        })
    }

    fn key(&self) -> Result<Key> {
        Key::from_slice(&unhex(&self.key)?)
    }
}

impl Header {
    fn key(&self, password: &str) -> Result<Key> {
        // Valeurs lues dans un fichier : bornées pour qu'il ne puisse pas épuiser la mémoire.
        if self.m_cost_kib > 1024 * 1024 || self.t_cost > 32 || self.p_cost > 16 {
            return Err(damaged());
        }
        let p = KdfParams { m_cost_kib: self.m_cost_kib, t_cost: self.t_cost, p_cost: self.p_cost };
        let kek = crypto::derive(password, &unhex(&self.salt)?, p)?;
        crypto::unwrap_key(&kek, &unhex(&self.wrapped_key)?, KEY_AAD)
    }
}

/// Données liées à chaque bloc.
fn aad(header: &[u8], index: u64, last: bool) -> Vec<u8> {
    let mut a = Sha256::digest(header).to_vec();
    a.extend_from_slice(&index.to_le_bytes());
    a.push(last as u8);
    a
}

/// Remplit `buf` autant que possible ; moins que sa taille = fin du fichier.
fn read_block(r: &mut impl Read, buf: &mut [u8]) -> Result<usize> {
    let mut n = 0;
    while n < buf.len() {
        match r.read(&mut buf[n..])? {
            0 => break,
            k => n += k,
        }
    }
    Ok(n)
}

pub fn encrypt(src: &Path, dest: &Path, p: &Protection) -> Result<()> {
    let key = p.key()?;
    let header = serde_json::to_vec(&p.header)?;
    let mut r = File::open(src)?;
    let mut w = BufWriter::new(File::create(dest)?);
    w.write_all(MAGIC)?;
    w.write_all(&(header.len() as u32).to_le_bytes())?;
    w.write_all(&header)?;
    let mut cur = vec![0u8; BLOCK];
    let mut next = vec![0u8; BLOCK];
    let mut len = read_block(&mut r, &mut cur)?;
    for index in 0.. {
        let next_len = read_block(&mut r, &mut next)?;
        let sealed = crypto::seal(&key, &cur[..len], &aad(&header, index, next_len == 0))?;
        w.write_all(&(sealed.len() as u32).to_le_bytes())?;
        w.write_all(&sealed)?;
        if next_len == 0 {
            break;
        }
        std::mem::swap(&mut cur, &mut next);
        len = next_len;
    }
    w.into_inner().map_err(|e| e.into_error())?.sync_all()?;
    Ok(())
}

/// Lit l'en-tête ; `None` si le fichier n'est pas une sauvegarde protégée.
fn read_header(r: &mut impl Read) -> Result<Option<(Header, Vec<u8>)>> {
    let mut magic = [0u8; MAGIC.len()];
    if read_block(r, &mut magic)? < magic.len() || &magic != MAGIC {
        return Ok(None);
    }
    let mut n = [0u8; 4];
    r.read_exact(&mut n).map_err(|_| damaged())?;
    let n = u32::from_le_bytes(n) as usize;
    if n > MAX_HEADER {
        return Err(damaged());
    }
    let mut raw = vec![0u8; n];
    r.read_exact(&mut raw).map_err(|_| damaged())?;
    let header = serde_json::from_slice(&raw).map_err(|_| damaged())?;
    Ok(Some((header, raw)))
}

/// Clé déjà connue du coffre : pas de mot de passe à demander.
fn known(header: &Header, local: Option<&Protection>) -> bool {
    local.is_some_and(|p| &p.header == header)
}

pub fn is_protected(archive: &Path) -> Result<bool> {
    Ok(read_header(&mut File::open(archive)?)?.is_some())
}

pub fn needs_password(archive: &Path, local: Option<&Protection>) -> Result<bool> {
    Ok(read_header(&mut File::open(archive)?)?.is_some_and(|(h, _)| !known(&h, local)))
}

pub fn decrypt(src: &Path, dest: &Path, password: Option<&str>, local: Option<&Protection>) -> Result<()> {
    let mut r = BufReader::new(File::open(src)?);
    let (header, raw) = read_header(&mut r)?.ok_or_else(damaged)?;
    let key = match (local.filter(|_| known(&header, local)), password) {
        (Some(p), _) => p.key()?,
        (None, Some(pw)) => header.key(pw)?,
        (None, None) => return Err(AppError::Invalid("Cette sauvegarde est protégée par un mot de passe".into())),
    };
    let mut w = BufWriter::new(File::create(dest)?);
    let mut len = [0u8; 4];
    if read_block(&mut r, &mut len)? < 4 {
        return Err(damaged());
    }
    let mut buf = Vec::new();
    for index in 0.. {
        let n = u32::from_le_bytes(len) as usize;
        if n > BLOCK + 64 {
            return Err(damaged());
        }
        buf.resize(n, 0);
        r.read_exact(&mut buf).map_err(|_| damaged())?;
        let last = match read_block(&mut r, &mut len)? {
            0 => true,
            4 => false,
            _ => return Err(damaged()),
        };
        w.write_all(&crypto::open(&key, &buf, &aad(&raw, index, last)).map_err(|_| damaged())?)?;
        if last {
            break;
        }
    }
    w.flush()?;
    Ok(())
}
