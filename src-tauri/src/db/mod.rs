//! Connexion SQLite et migrations versionnées.
//!
//! Chaque migration est un fichier SQL numéroté. `PRAGMA user_version` mémorise
//! la dernière migration appliquée. On n'édite **jamais** une migration publiée :
//! toute évolution du schéma ajoute un nouveau fichier.

use crate::error::{AppError, Result};
use rusqlite::Connection;
use std::path::Path;

/// Migrations dans l'ordre. L'index + 1 est la version du schéma.
const MIGRATIONS: &[&str] = &[
    include_str!("migrations/001_initial.sql"),
    include_str!("migrations/002_templates.sql"),
    include_str!("migrations/003_databases.sql"),
    include_str!("migrations/004_locked_pages.sql"),
    include_str!("migrations/005_agenda.sql"),
    include_str!("migrations/006_categories.sql"),
    include_str!("migrations/007_versions.sql"),
    include_str!("migrations/008_tasks_subtasks_repeat.sql"),
    include_str!("migrations/009_fts_rowid.sql"),
    include_str!("migrations/010_category_icons.sql"),
    include_str!("migrations/011_fts_props.sql"),
    include_str!("migrations/012_version_files.sql"),
    include_str!("migrations/013_event_reminder.sql"),
    include_str!("migrations/014_locked_task_notes.sql"),
    include_str!("migrations/015_files_text_ai_chats.sql"),
];

/// Version de schéma attendue par cette version de l'application.
pub const SCHEMA_VERSION: i64 = MIGRATIONS.len() as i64;

pub fn open(path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(path)?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

/// `secure_delete` : le contenu supprimé ou remplacé est écrasé par des zéros, pour
/// qu'une page verrouillée ne laisse pas sa version en clair dans les pages libres.
pub fn configure(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 5000;
         PRAGMA secure_delete = ON;",
    )?;
    Ok(())
}

pub fn schema_version(conn: &Connection) -> Result<i64> {
    Ok(conn.query_row("PRAGMA user_version", [], |r| r.get(0))?)
}

/// Applique les migrations manquantes, chacune dans sa transaction.
pub fn migrate(conn: &mut Connection) -> Result<()> {
    let current = schema_version(conn)?;
    if current > SCHEMA_VERSION {
        return Err(AppError::Invalid(format!(
            "Ce coffre a été créé par une version plus récente de Carnet (schéma {current}, \
             cette version gère jusqu'au schéma {SCHEMA_VERSION}). Mets l'application à jour."
        )));
    }
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(current as usize) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", (i + 1) as i64)?;
        tx.commit()?;
    }
    Ok(())
}

/// Efface les traces en clair laissées par une donnée remplacée : fusion de l'index
/// plein texte (les suppressions FTS5 ne sont que des marqueurs avant fusion), puis
/// recopie du journal WAL dans la base et remise à zéro du journal.
pub fn scrub(conn: &Connection) -> Result<()> {
    conn.execute("INSERT INTO pages_fts(pages_fts) VALUES('optimize')", [])?;
    conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))?;
    Ok(())
}
