-- Migration 006 : catégories et propriétés de page (V8).

CREATE TABLE categories (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color      TEXT NOT NULL,
  position   REAL NOT NULL,
  created_at INTEGER NOT NULL
);

-- Une catégorie s'applique à une page, une tâche ou un événement.
CREATE TABLE item_categories (
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  item_type   TEXT NOT NULL CHECK (item_type IN ('page', 'task', 'event')),
  item_id     TEXT NOT NULL,
  PRIMARY KEY (category_id, item_type, item_id)
);
CREATE INDEX idx_item_categories_item ON item_categories(item_type, item_id);

CREATE TRIGGER trg_pages_categories AFTER DELETE ON pages
BEGIN DELETE FROM item_categories WHERE item_type = 'page' AND item_id = OLD.id; END;
CREATE TRIGGER trg_tasks_categories AFTER DELETE ON tasks
BEGIN DELETE FROM item_categories WHERE item_type = 'task' AND item_id = OLD.id; END;
CREATE TRIGGER trg_events_categories AFTER DELETE ON events
BEGIN DELETE FROM item_categories WHERE item_type = 'event' AND item_id = OLD.id; END;

-- Propriétés libres, communes au coffre, utilisables sur n'importe quelle page.
CREATE TABLE page_properties (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL UNIQUE COLLATE NOCASE,
  type     TEXT NOT NULL,                 -- text | number | date | checkbox | url | select
  options  TEXT NOT NULL DEFAULT '{}',    -- JSON : choix d'une sélection
  position REAL NOT NULL
);

CREATE TABLE page_property_values (
  page_id     TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES page_properties(id) ON DELETE CASCADE,
  value       TEXT NOT NULL,              -- JSON
  PRIMARY KEY (page_id, property_id)
);
