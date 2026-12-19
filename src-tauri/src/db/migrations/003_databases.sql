-- Migration 003 : bases de données (V3).
-- Une base est une page `kind = 'database'` ; ses lignes sont des pages enfants.

CREATE TABLE db_properties (
  id          TEXT PRIMARY KEY,
  database_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL,        -- text | number | date | select | multi_select | checkbox | url | relation | formula
  options     TEXT NOT NULL DEFAULT '{}',  -- JSON : choix, base liée, expression…
  position    REAL NOT NULL
);
CREATE INDEX idx_db_properties_db ON db_properties(database_id, position);

CREATE TABLE db_values (
  page_id     TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES db_properties(id) ON DELETE CASCADE,
  value       TEXT NOT NULL,        -- JSON
  PRIMARY KEY (page_id, property_id)
);

CREATE TABLE db_views (
  id          TEXT PRIMARY KEY,
  database_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL,        -- table | board | list | gallery | calendar
  config      TEXT NOT NULL DEFAULT '{}',  -- JSON : filtres, tris, groupement, propriétés visibles…
  position    REAL NOT NULL
);
CREATE INDEX idx_db_views_db ON db_views(database_id, position);
