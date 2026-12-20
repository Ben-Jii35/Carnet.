//! Primitives de chiffrement des pages verrouillées.
//!
//! - Dérivation du mot de passe : **Argon2id** (sel aléatoire de 16 octets, paramètres
//!   enregistrés avec la page pour pouvoir les durcir plus tard).
//! - Chiffrement authentifié : **XChaCha20-Poly1305** (clé 256 bits, nonce aléatoire de
//!   192 bits, sans risque de collision). Les données associées (AAD) lient chaque
//!   bloc chiffré à son rôle et à sa page : un bloc copié ailleurs ne se déchiffre pas.
//!
//! Le mot de passe ne chiffre pas directement le contenu : il protège une **clé de page**
//! aléatoire. Changer de mot de passe ne re-chiffre donc que cette clé.

use crate::error::{AppError, Result};
use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use rand_core::{OsRng, RngCore};
use zeroize::{Zeroize, Zeroizing};

pub const NONCE_LEN: usize = 24;
pub const KEY_LEN: usize = 32;
pub const SALT_LEN: usize = 16;

/// Paramètres Argon2id. Défaut : 64 Mio, 3 passes, 1 voie (recommandation OWASP).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KdfParams {
    pub m_cost_kib: u32,
    pub t_cost: u32,
    pub p_cost: u32,
}

pub const DEFAULT_KDF: KdfParams = KdfParams { m_cost_kib: 64 * 1024, t_cost: 3, p_cost: 1 };

/// Clé symétrique effacée de la mémoire à sa destruction.
#[derive(Clone)]
pub struct Key(Zeroizing<[u8; KEY_LEN]>);

impl Key {
    pub fn random() -> Self {
        let mut k = Zeroizing::new([0u8; KEY_LEN]);
        OsRng.fill_bytes(k.as_mut());
        Key(k)
    }

    pub fn from_bytes(b: &[u8]) -> Result<Self> {
        Self::from_slice(b)
    }

    fn from_slice(b: &[u8]) -> Result<Self> {
        if b.len() != KEY_LEN {
            return Err(AppError::Invalid("Clé de page invalide".into()));
        }
        let mut k = Zeroizing::new([0u8; KEY_LEN]);
        k.copy_from_slice(b);
        Ok(Key(k))
    }

    pub fn bytes(&self) -> &[u8] {
        self.0.as_ref()
    }
}

impl std::fmt::Debug for Key {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Key(…)")
    }
}

pub fn random_bytes(n: usize) -> Vec<u8> {
    let mut b = vec![0u8; n];
    OsRng.fill_bytes(&mut b);
    b
}

/// Dérive une clé de chiffrement de clé (KEK) depuis le mot de passe.
pub fn derive(password: &str, salt: &[u8], p: KdfParams) -> Result<Key> {
    let params = Params::new(p.m_cost_kib, p.t_cost, p.p_cost, Some(KEY_LEN))
        .map_err(|e| AppError::Invalid(format!("Paramètres Argon2 invalides : {e}")))?;
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut out = Zeroizing::new([0u8; KEY_LEN]);
    argon
        .hash_password_into(password.as_bytes(), salt, out.as_mut())
        .map_err(|e| AppError::Invalid(format!("Dérivation du mot de passe impossible : {e}")))?;
    Ok(Key(out))
}

/// Chiffre `plain` : renvoie `nonce || chiffré+étiquette`.
pub fn seal(key: &Key, plain: &[u8], aad: &[u8]) -> Result<Vec<u8>> {
    let cipher = XChaCha20Poly1305::new_from_slice(key.bytes()).map_err(|_| AppError::Invalid("Clé invalide".into()))?;
    let nonce = random_bytes(NONCE_LEN);
    let ct = cipher
        .encrypt(XNonce::from_slice(&nonce), Payload { msg: plain, aad })
        .map_err(|_| AppError::Invalid("Chiffrement impossible".into()))?;
    let mut out = nonce;
    out.extend_from_slice(&ct);
    Ok(out)
}

/// Déchiffre un bloc produit par [`seal`]. Échoue si la clé, l'AAD ou les données ne correspondent pas.
pub fn open(key: &Key, blob: &[u8], aad: &[u8]) -> Result<Zeroizing<Vec<u8>>> {
    if blob.len() < NONCE_LEN + 16 {
        return Err(AppError::Invalid("Données chiffrées tronquées".into()));
    }
    let cipher = XChaCha20Poly1305::new_from_slice(key.bytes()).map_err(|_| AppError::Invalid("Clé invalide".into()))?;
    let (nonce, ct) = blob.split_at(NONCE_LEN);
    cipher
        .decrypt(XNonce::from_slice(nonce), Payload { msg: ct, aad })
        .map(Zeroizing::new)
        .map_err(|_| AppError::Invalid("Déchiffrement impossible : données altérées ou mauvaise clé".into()))
}

/// Protège la clé de page avec la KEK dérivée du mot de passe.
pub fn wrap_key(kek: &Key, page_key: &Key, aad: &[u8]) -> Result<Vec<u8>> {
    seal(kek, page_key.bytes(), aad)
}

pub fn unwrap_key(kek: &Key, wrapped: &[u8], aad: &[u8]) -> Result<Key> {
    let mut raw = open(kek, wrapped, aad).map_err(|_| AppError::Invalid("Mot de passe incorrect".into()))?;
    let k = Key::from_slice(&raw);
    raw.zeroize();
    k
}

#[cfg(test)]
mod tests {
    use super::*;

    const FAST: KdfParams = KdfParams { m_cost_kib: 1024, t_cost: 1, p_cost: 1 };

    #[test]
    fn seal_open_roundtrip_and_tamper_detection() {
        let k = Key::random();
        let blob = seal(&k, b"secret", b"aad").unwrap();
        assert_eq!(&open(&k, &blob, b"aad").unwrap()[..], b"secret");
        assert!(open(&k, &blob, b"autre").is_err());
        let mut bad = blob.clone();
        *bad.last_mut().unwrap() ^= 1;
        assert!(open(&k, &bad, b"aad").is_err());
        assert!(open(&Key::random(), &blob, b"aad").is_err());
        // Deux chiffrements du même texte diffèrent (nonce aléatoire).
        assert_ne!(seal(&k, b"secret", b"aad").unwrap(), blob);
    }

    #[test]
    fn password_wraps_page_key() {
        let salt = random_bytes(SALT_LEN);
        let kek = derive("correct horse", &salt, FAST).unwrap();
        let pk = Key::random();
        let w = wrap_key(&kek, &pk, b"key:p1").unwrap();
        let again = derive("correct horse", &salt, FAST).unwrap();
        assert_eq!(unwrap_key(&again, &w, b"key:p1").unwrap().bytes(), pk.bytes());
        let wrong = derive("Correct horse", &salt, FAST).unwrap();
        assert_eq!(unwrap_key(&wrong, &w, b"key:p1").unwrap_err().to_string(), "Mot de passe incorrect");
    }
}
