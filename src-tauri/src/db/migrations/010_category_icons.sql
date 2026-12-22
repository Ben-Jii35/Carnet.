-- Migration 010 : icône des catégories.
-- NULL = automatique : l'interface la déduit du nom.
ALTER TABLE categories ADD COLUMN icon TEXT;
