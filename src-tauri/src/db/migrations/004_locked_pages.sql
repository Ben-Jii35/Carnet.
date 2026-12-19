-- Migration 004 : pages verrouillées (V5).
-- NE PAS MODIFIER après publication : ajouter une nouvelle migration.

-- Clé de page protégée par le mot de passe (Argon2id + XChaCha20-Poly1305).
CREATE TABLE page_keys (
  page_id     TEXT PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
  kdf         TEXT NOT NULL DEFAULT 'argon2id',
  m_cost      INTEGER NOT NULL,
  t_cost      INTEGER NOT NULL,
  p_cost      INTEGER NOT NULL,
  salt        BLOB NOT NULL,
  wrapped_key BLOB NOT NULL,         -- nonce || clé de page chiffrée
  hint        TEXT,                  -- indice facultatif, en clair
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- Fichiers chiffrés d'une page verrouillée : files/attachments/<id>.bin.
-- Le type et le nom du fichier sont chiffrés avec le contenu.
CREATE TABLE locked_files (
  id          TEXT PRIMARY KEY,      -- 'enc-' || uuid
  page_id     TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  size        INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  orphaned_at INTEGER
);
CREATE INDEX idx_locked_files_page ON locked_files(page_id);
