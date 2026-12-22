-- Migration 012 : fichiers utilisés par chaque version de l'historique (liste JSON d'identifiants),
-- pour qu'une image retirée d'une page ne soit pas effacée tant qu'une version la montre.
-- NULL : version d'avant cette migration, calculée à la première recherche de fichiers inutilisés.

ALTER TABLE page_versions ADD COLUMN files TEXT;
