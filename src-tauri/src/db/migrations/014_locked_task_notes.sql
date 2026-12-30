-- Migration 014 : notes de tâche verrouillées. `notes_secret` contient les notes chiffrées
-- (nonce || chiffré) et `notes` est alors vide. NULL : notes en clair.
-- La clé, protégée par le mot de passe des Paramètres, est dans `settings` (« noteLock »).

ALTER TABLE tasks ADD COLUMN notes_secret BLOB;
