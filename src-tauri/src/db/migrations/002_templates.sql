-- Migration 002 : modèles de pages (V2).
ALTER TABLE pages ADD COLUMN is_template INTEGER NOT NULL DEFAULT 0;
