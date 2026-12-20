-- Migration 008 : sous-tâches et tâches répétées (V9).
-- `parent_id` sans clé étrangère : la suppression en cascade est faite par le code
-- (une colonne référencée ne peut pas être retirée par ALTER TABLE).

ALTER TABLE tasks ADD COLUMN parent_id TEXT;
ALTER TABLE tasks ADD COLUMN rrule TEXT;
CREATE INDEX idx_tasks_parent ON tasks(parent_id);
