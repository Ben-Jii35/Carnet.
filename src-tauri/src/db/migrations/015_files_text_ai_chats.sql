-- Migration 015 (Carnet 1.6).
-- Texte des fichiers joints (Word, Excel, PowerPoint, OpenDocument, texte), pour la recherche.
-- Rempli à l'ajout d'un fichier, et en arrière-plan pour ceux d'avant.
CREATE TABLE file_text (
  file_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  text    TEXT NOT NULL
);

-- Conversations avec l'assistant, une par page. Jamais pour une page verrouillée.
CREATE TABLE ai_chats (
  page_id    TEXT PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
  data       TEXT NOT NULL,          -- JSON : messages
  updated_at INTEGER NOT NULL
);

-- Pages, bases et dossiers sous le mot de passe commun : `pages.is_locked = 2` (1 : mot de passe propre).
-- Valeurs des colonnes d'une fiche dont la base est verrouillée, chiffrées avec la clé de la fiche.
CREATE TABLE locked_values (
  page_id TEXT PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE,
  data    BLOB NOT NULL
);

-- Une table FTS5 ne s'agrandit pas : on la recrée avec la colonne `files` (noms et textes des fichiers
-- d'une page, images exceptées).
CREATE TEMP TABLE fts_copy AS SELECT rowid AS rid, title, text, page_id, props FROM pages_fts;
DROP TABLE pages_fts;
CREATE VIRTUAL TABLE pages_fts USING fts5(
  title, text, page_id UNINDEXED, props, files,
  tokenize = 'unicode61 remove_diacritics 2'
);
INSERT INTO pages_fts (rowid, title, text, page_id, props, files)
  SELECT c.rid, c.title, c.text, c.page_id, c.props,
    (SELECT group_concat(f.original_name, ' · ') FROM file_refs r JOIN files f ON f.id = r.file_id AND f.category <> 'images'
      JOIN pages p ON p.id = r.page_id AND p.is_locked = 0 WHERE r.page_id = c.page_id)
  FROM fts_copy c;
DROP TABLE fts_copy;
