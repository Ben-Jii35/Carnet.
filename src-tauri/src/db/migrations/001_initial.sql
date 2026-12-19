-- Migration 001 : schéma initial (V1).
-- NE PAS MODIFIER après publication : ajouter une nouvelle migration.

CREATE TABLE files (
  id            TEXT PRIMARY KEY,          -- sha256 hex du contenu
  category      TEXT NOT NULL,             -- images | documents | drawings | attachments
  ext           TEXT NOT NULL,
  mime          TEXT NOT NULL,
  size          INTEGER NOT NULL,
  original_name TEXT,
  created_at    INTEGER NOT NULL,
  orphaned_at   INTEGER                    -- plus aucune référence depuis cette date
);

CREATE TABLE pages (
  id          TEXT PRIMARY KEY,
  parent_id   TEXT REFERENCES pages(id),
  kind        TEXT NOT NULL DEFAULT 'document',
  title       TEXT NOT NULL DEFAULT '',
  icon        TEXT,
  cover_file  TEXT REFERENCES files(id),
  position    REAL NOT NULL,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  is_locked   INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  trashed_at  INTEGER
);
CREATE INDEX idx_pages_parent ON pages(parent_id, position);

CREATE TABLE page_content (
  page_id TEXT PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
  format  TEXT NOT NULL,
  data    BLOB NOT NULL,
  text    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE file_refs (
  page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES files(id),
  PRIMARY KEY (page_id, file_id)
);
CREATE INDEX idx_file_refs_file ON file_refs(file_id);

CREATE TABLE page_links (
  source_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  PRIMARY KEY (source_id, target_id)
);

CREATE VIRTUAL TABLE pages_fts USING fts5(
  title, text, page_id UNINDEXED,
  tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
