-- Migration 011 : la recherche couvre aussi les colonnes des bases de données.
-- `fts_props` donne le texte cherchable des valeurs d'une ligne : noms des choix et titres des
-- pages liées plutôt que leurs identifiants. Cases à cocher et formules (calculées à l'écran) exclues.
-- Vue temporaire : une vue gardée dans le schéma bloquerait les futurs ALTER TABLE.
CREATE TEMP VIEW fts_props AS
SELECT v.page_id AS page_id, pr.id AS property_id, pr.position AS position,
  CASE pr.type
    WHEN 'select' THEN (
      SELECT json_extract(c.value, '$.name') FROM json_each(pr.options, '$.choices') c
      WHERE json_extract(c.value, '$.id') = json_extract(v.value, '$'))
    WHEN 'multi_select' THEN (
      SELECT group_concat(json_extract(c.value, '$.name'), ', ') FROM json_each(pr.options, '$.choices') c
      WHERE json_extract(c.value, '$.id') IN (SELECT value FROM json_each(v.value)))
    WHEN 'relation' THEN (
      SELECT group_concat(t.title, ', ') FROM pages t WHERE t.id IN (SELECT value FROM json_each(v.value)))
    WHEN 'text' THEN json_extract(v.value, '$')
    WHEN 'url' THEN json_extract(v.value, '$')
    WHEN 'number' THEN json_extract(v.value, '$')
    WHEN 'date' THEN json_extract(v.value, '$')
  END AS txt
FROM db_values v
JOIN db_properties pr ON pr.id = v.property_id
JOIN pages p ON p.id = v.page_id AND p.parent_id = pr.database_id AND p.is_locked = 0;

-- Une table FTS5 ne s'agrandit pas : on la recrée avec la colonne `props`.
CREATE TEMP TABLE fts_copy AS SELECT rowid AS rid, title, text, page_id FROM pages_fts;
DROP TABLE pages_fts;
CREATE VIRTUAL TABLE pages_fts USING fts5(
  title, text, page_id UNINDEXED, props,
  tokenize = 'unicode61 remove_diacritics 2'
);
INSERT INTO pages_fts (rowid, title, text, page_id, props)
  SELECT c.rid, c.title, c.text, c.page_id,
    (SELECT group_concat(txt, ' · ') FROM (SELECT txt FROM fts_props WHERE page_id = c.page_id AND txt <> '' ORDER BY position))
  FROM fts_copy c;
DROP TABLE fts_copy;
DROP VIEW fts_props;
