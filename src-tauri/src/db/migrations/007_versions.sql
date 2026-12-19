-- Migration 007 : historique des versions des pages (V9).
-- Jamais pour une page verrouillée : ses versions en clair sont effacées au verrouillage.

CREATE TABLE page_versions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  page_id    TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  title      TEXT NOT NULL,
  format     TEXT NOT NULL,
  data       BLOB NOT NULL,
  words      INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX page_versions_by_page ON page_versions (page_id, created_at DESC);
