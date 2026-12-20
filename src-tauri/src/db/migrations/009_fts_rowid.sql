-- Index plein texte aligné sur pages.rowid : une page se retrouve dans l'index par son rowid
-- au lieu d'un parcours complet (enregistrement en temps constant sur un gros coffre).
CREATE TEMP TABLE fts_copy AS SELECT title, text, page_id FROM pages_fts;
DELETE FROM pages_fts;
INSERT INTO pages_fts (rowid, title, text, page_id)
  SELECT p.rowid, c.title, c.text, c.page_id FROM fts_copy c JOIN pages p ON p.id = c.page_id;
DROP TABLE fts_copy;
