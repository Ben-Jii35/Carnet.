-- Migration 005 : tâches, calendriers et événements (V7).
-- Les dates sont en heure locale « flottante » : 'AAAA-MM-JJ' (journée entière)
-- ou 'AAAA-MM-JJTHH:MM:SS'. Les fichiers .ics importés sont convertis à l'import.

CREATE TABLE tasks (
  id           TEXT PRIMARY KEY,
  uid          TEXT NOT NULL UNIQUE,          -- UID iCalendar (VTODO)
  title        TEXT NOT NULL,
  notes        TEXT NOT NULL DEFAULT '',
  done         INTEGER NOT NULL DEFAULT 0,
  priority     INTEGER NOT NULL DEFAULT 0,    -- 0 aucune, 1 basse, 2 moyenne, 3 haute
  due          TEXT,
  page_id      TEXT REFERENCES pages(id) ON DELETE SET NULL,
  position     REAL NOT NULL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE INDEX idx_tasks_due ON tasks(done, due);

CREATE TABLE calendars (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  color        TEXT NOT NULL,
  source       TEXT NOT NULL,                 -- local | import | subscription
  url          TEXT,                          -- abonnement
  visible      INTEGER NOT NULL DEFAULT 1,
  refreshed_at INTEGER,
  position     REAL NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE TABLE events (
  id             TEXT PRIMARY KEY,
  calendar_id    TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
  uid            TEXT NOT NULL,
  recurrence_id  TEXT NOT NULL DEFAULT '',    -- occurrence modifiée d'une série ('' = événement maître)
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  location       TEXT NOT NULL DEFAULT '',
  start          TEXT NOT NULL,
  end            TEXT,
  all_day        INTEGER NOT NULL DEFAULT 0,
  rrule          TEXT,
  exdates        TEXT NOT NULL DEFAULT '[]',  -- JSON : dates exclues
  page_id        TEXT REFERENCES pages(id) ON DELETE SET NULL,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  UNIQUE (calendar_id, uid, recurrence_id)
);
CREATE INDEX idx_events_start ON events(calendar_id, start);
