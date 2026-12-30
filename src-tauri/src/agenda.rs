//! Tâches, calendriers et événements (V7), import / abonnement / export iCalendar.

use crate::categories::{self, ItemType};
use crate::error::{AppError, Result};
use crate::ical::{self, IcsEvent, IcsTodo};
use crate::util::{new_id, now_ms};
use chrono::{Duration, NaiveDateTime};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

pub const SOURCE_LOCAL: &str = "local";
pub const SOURCE_IMPORT: &str = "import";
pub const SOURCE_SUBSCRIPTION: &str = "subscription";
const DEFAULT_COLORS: [&str; 6] = ["#d9730d", "#2f7fc1", "#448361", "#9065b0", "#c14c8a", "#787774"];

fn valid_date(s: &str) -> bool {
    ical::parse_floating(s).is_some()
}

fn check_date(s: Option<&str>) -> Result<()> {
    match s {
        Some(d) if !valid_date(d) => Err(AppError::Invalid(format!("Date invalide : {d}"))),
        _ => Ok(()),
    }
}

fn check_page(conn: &Connection, page_id: Option<&str>) -> Result<()> {
    if let Some(p) = page_id {
        let ok: bool = conn
            .query_row("SELECT 1 FROM pages WHERE id = ?1", [p], |_| Ok(true))
            .optional()?
            .unwrap_or(false);
        if !ok {
            return Err(AppError::NotFound("page".into()));
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Tâches

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub uid: String,
    pub title: String,
    pub notes: String,
    pub done: bool,
    pub priority: i64,
    pub due: Option<String>,
    pub page_id: Option<String>,
    pub position: f64,
    pub created_at: i64,
    pub updated_at: i64,
    pub completed_at: Option<i64>,
    /// Tâche parente (un seul niveau de sous-tâches).
    pub parent_id: Option<String>,
    /// Répétition (RRULE iCalendar) : une tâche répétée terminée repart à l'échéance suivante.
    pub rrule: Option<String>,
    /// Notes chiffrées ([`crate::task_notes`]) : `notes` est vide.
    pub notes_locked: bool,
}

/// Tâche supprimée, avec de quoi la remettre telle quelle (« Annuler »), notes chiffrées comprises.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeletedTask {
    #[serde(flatten)]
    pub task: Task,
    /// Notes chiffrées, en hexadécimal.
    pub secret: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInput {
    pub title: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub done: bool,
    #[serde(default)]
    pub priority: i64,
    #[serde(default)]
    pub due: Option<String>,
    #[serde(default)]
    pub page_id: Option<String>,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub rrule: Option<String>,
}

const TASK_COLS: &str =
    "id, uid, title, notes, done, priority, due, page_id, position, created_at, updated_at, completed_at, parent_id, rrule, notes_secret IS NOT NULL";

fn task_row(r: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        uid: r.get(1)?,
        title: r.get(2)?,
        notes: r.get(3)?,
        done: r.get::<_, i64>(4)? != 0,
        priority: r.get(5)?,
        due: r.get(6)?,
        page_id: r.get(7)?,
        position: r.get(8)?,
        created_at: r.get(9)?,
        updated_at: r.get(10)?,
        completed_at: r.get(11)?,
        parent_id: r.get(12)?,
        rrule: r.get(13)?,
        notes_locked: r.get(14)?,
    })
}

pub fn task_list(conn: &Connection) -> Result<Vec<Task>> {
    let mut st = conn.prepare(&format!(
        "SELECT {TASK_COLS} FROM tasks ORDER BY done, due IS NULL, due, priority DESC, position"
    ))?;
    let rows = st.query_map([], task_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn task_get(conn: &Connection, id: &str) -> Result<Task> {
    conn.query_row(&format!("SELECT {TASK_COLS} FROM tasks WHERE id = ?1"), [id], task_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound("tâche".into()))
}

fn validate_task(conn: &Connection, t: &TaskInput) -> Result<()> {
    if t.title.trim().is_empty() {
        return Err(AppError::Invalid("Le titre de la tâche est vide.".into()));
    }
    if !(0..=3).contains(&t.priority) {
        return Err(AppError::Invalid("Priorité invalide.".into()));
    }
    check_date(t.due.as_deref())?;
    if let Some(r) = t.rrule.as_deref().filter(|r| !r.is_empty()) {
        if crate::ical::parse_rrule(r).is_none() {
            return Err(AppError::Invalid("Répétition invalide.".into()));
        }
        if t.due.is_none() {
            return Err(AppError::Invalid("Une tâche répétée a besoin d'une échéance.".into()));
        }
    }
    check_page(conn, t.page_id.as_deref())
}

/// Le parent doit exister et être lui-même une tâche de premier niveau.
fn check_parent(conn: &Connection, id: Option<&str>, parent: Option<&str>) -> Result<()> {
    let Some(parent) = parent else { return Ok(()) };
    if Some(parent) == id {
        return Err(AppError::Invalid("Une tâche ne peut pas être sa propre sous-tâche.".into()));
    }
    let p = task_get(conn, parent)?;
    if p.parent_id.is_some() {
        return Err(AppError::Invalid("Un seul niveau de sous-tâches.".into()));
    }
    if let Some(id) = id {
        let has_children: bool = conn.query_row("SELECT EXISTS(SELECT 1 FROM tasks WHERE parent_id = ?1)", [id], |r| r.get(0))?;
        if has_children {
            return Err(AppError::Invalid("Une tâche qui a des sous-tâches ne peut pas devenir une sous-tâche.".into()));
        }
    }
    Ok(())
}

/// Échéance suivante d'une tâche répétée : la première après `due` qui n'est pas déjà passée.
pub fn next_due(due: &str, rrule: &str, today: chrono::NaiveDate) -> Option<String> {
    let rule = crate::ical::parse_rrule(rrule)?;
    let all_day = !due.contains('T');
    let start = crate::ical::parse_floating(due)?;
    let floor = start.max(today.and_hms_opt(0, 0, 0)? - chrono::Duration::seconds(1));
    let horizon = floor + chrono::Duration::days(366 * 5);
    let next = crate::ical::occurrences(start, chrono::Duration::zero(), &rule, &[], floor + chrono::Duration::seconds(1), horizon)
        .into_iter()
        .find(|d| *d > start && *d > floor)?;
    Some(if all_day { next.format("%Y-%m-%d").to_string() } else { next.format("%Y-%m-%dT%H:%M:%S").to_string() })
}

pub fn task_create(conn: &Connection, t: &TaskInput) -> Result<Task> {
    validate_task(conn, t)?;
    check_parent(conn, None, t.parent_id.as_deref())?;
    let id = new_id();
    let now = now_ms();
    let pos: f64 = conn.query_row("SELECT COALESCE(MAX(position), 0) + 1 FROM tasks", [], |r| r.get(0))?;
    conn.execute(
        "INSERT INTO tasks (id, uid, title, notes, done, priority, due, page_id, position, created_at, updated_at, completed_at, parent_id, rrule)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10, ?11, ?12, ?13)",
        params![
            id,
            format!("{id}@carnet"),
            t.title.trim(),
            t.notes,
            t.done as i64,
            t.priority,
            t.due,
            t.page_id,
            pos,
            now,
            t.done.then_some(now),
            t.parent_id,
            t.rrule.as_deref().filter(|r| !r.is_empty())
        ],
    )?;
    task_get(conn, &id)
}

pub fn task_update(conn: &Connection, id: &str, t: &TaskInput) -> Result<Task> {
    validate_task(conn, t)?;
    check_parent(conn, Some(id), t.parent_id.as_deref())?;
    let old = task_get(conn, id)?;
    let now = now_ms();
    let rrule = t.rrule.as_deref().filter(|r| !r.is_empty());
    let mut done = t.done;
    let mut due = t.due.clone();
    // Tâche répétée cochée : elle repart à l'échéance suivante, ses sous-tâches sont remises à faire.
    if !old.done && t.done {
        if let (Some(r), Some(d)) = (rrule, t.due.as_deref()) {
            if let Some(next) = next_due(d, r, chrono::Local::now().date_naive()) {
                done = false;
                due = Some(next);
                conn.execute("UPDATE tasks SET done = 0, completed_at = NULL, updated_at = ?2 WHERE parent_id = ?1", params![id, now])?;
            }
        }
    }
    let completed = match (old.done, done) {
        (false, true) => Some(now),
        (true, true) => old.completed_at,
        _ => None,
    };
    conn.execute(
        "UPDATE tasks SET title = ?2, notes = CASE WHEN notes_secret IS NULL THEN ?3 ELSE '' END, done = ?4, priority = ?5, due = ?6, page_id = ?7,
         updated_at = ?8, completed_at = ?9, parent_id = ?10, rrule = ?11 WHERE id = ?1",
        params![id, t.title.trim(), t.notes, done as i64, t.priority, due, t.page_id, now, completed, t.parent_id, rrule],
    )?;
    task_get(conn, id)
}

/// Supprime une tâche et ses sous-tâches. Renvoie de quoi les remettre, la tâche d'abord.
pub fn task_delete(conn: &Connection, id: &str) -> Result<Vec<DeletedTask>> {
    let gone = conn
        .prepare(&format!("SELECT {TASK_COLS}, hex(notes_secret) FROM tasks WHERE id = ?1 OR parent_id = ?1 ORDER BY id <> ?1, position"))?
        .query_map([id], |r| {
            let task = task_row(r)?;
            Ok(DeletedTask { secret: task.notes_locked.then(|| r.get(15)).transpose()?, task })
        })?
        .collect::<rusqlite::Result<_>>()?;
    conn.execute("DELETE FROM tasks WHERE parent_id = ?1", [id])?;
    conn.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
    Ok(gone)
}

/// Remet des tâches supprimées telles qu'elles étaient, avec leurs identifiants.
pub fn task_restore(conn: &mut Connection, tasks: &[DeletedTask]) -> Result<()> {
    let tx = conn.transaction()?;
    for DeletedTask { task: t, secret } in tasks {
        let secret = secret.as_deref().map(hex::decode).transpose().map_err(|_| AppError::Invalid("Notes chiffrées illisibles".into()))?;
        // Une page supprimée entre-temps n'est plus liée.
        tx.execute(
            "INSERT INTO tasks (id, uid, title, notes, done, priority, due, page_id, position, created_at, updated_at, completed_at, parent_id, rrule, notes_secret)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, (SELECT id FROM pages WHERE id = ?8), ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![t.id, t.uid, t.title, t.notes, t.done, t.priority, t.due, t.page_id, t.position, t.created_at, t.updated_at, t.completed_at, t.parent_id, t.rrule, secret],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Supprime les tâches terminées (et leurs sous-tâches). Renvoie le nombre de tâches supprimées.
pub fn task_clear_done(conn: &Connection) -> Result<usize> {
    let children = conn.execute(
        "DELETE FROM tasks WHERE parent_id IN (SELECT id FROM tasks WHERE done = 1 AND parent_id IS NULL)",
        [],
    )?;
    Ok(children + conn.execute("DELETE FROM tasks WHERE done = 1", [])?)
}

// ---------------------------------------------------------------------------
// Calendriers

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Calendar {
    pub id: String,
    pub name: String,
    pub color: String,
    pub source: String,
    pub url: Option<String>,
    pub visible: bool,
    pub refreshed_at: Option<i64>,
    pub read_only: bool,
    pub event_count: i64,
}

fn calendar_row(r: &Row) -> rusqlite::Result<Calendar> {
    let source: String = r.get(3)?;
    Ok(Calendar {
        id: r.get(0)?,
        name: r.get(1)?,
        color: r.get(2)?,
        read_only: source == SOURCE_SUBSCRIPTION,
        source,
        url: r.get(4)?,
        visible: r.get::<_, i64>(5)? != 0,
        refreshed_at: r.get(6)?,
        event_count: r.get(7)?,
    })
}

const CAL_SELECT: &str = "SELECT c.id, c.name, c.color, c.source, c.url, c.visible, c.refreshed_at,
    (SELECT COUNT(*) FROM events e WHERE e.calendar_id = c.id) FROM calendars c";

/// Liste les calendriers ; crée « Personnel » au premier appel.
pub fn calendar_list(conn: &Connection) -> Result<Vec<Calendar>> {
    let n: i64 = conn.query_row("SELECT COUNT(*) FROM calendars", [], |r| r.get(0))?;
    if n == 0 {
        insert_calendar(conn, "Personnel", DEFAULT_COLORS[0], SOURCE_LOCAL, None)?;
    }
    let mut st = conn.prepare(&format!("{CAL_SELECT} ORDER BY c.position"))?;
    let rows = st.query_map([], calendar_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn calendar_get(conn: &Connection, id: &str) -> Result<Calendar> {
    conn.query_row(&format!("{CAL_SELECT} WHERE c.id = ?1"), [id], calendar_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound("calendrier".into()))
}

fn insert_calendar(conn: &Connection, name: &str, color: &str, source: &str, url: Option<&str>) -> Result<String> {
    let id = new_id();
    let pos: f64 = conn.query_row("SELECT COALESCE(MAX(position), 0) + 1 FROM calendars", [], |r| r.get(0))?;
    conn.execute(
        "INSERT INTO calendars (id, name, color, source, url, visible, refreshed_at, position, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, NULL, ?6, ?7)",
        params![id, name.trim(), color, source, url, pos, now_ms()],
    )?;
    Ok(id)
}

fn next_color(conn: &Connection) -> Result<&'static str> {
    let n: i64 = conn.query_row("SELECT COUNT(*) FROM calendars", [], |r| r.get(0))?;
    Ok(DEFAULT_COLORS[(n as usize) % DEFAULT_COLORS.len()])
}

fn check_color(c: &str) -> Result<()> {
    let ok = c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|x| x.is_ascii_hexdigit());
    if ok { Ok(()) } else { Err(AppError::Invalid("Couleur invalide.".into())) }
}

pub fn calendar_create(conn: &Connection, name: &str) -> Result<Calendar> {
    if name.trim().is_empty() {
        return Err(AppError::Invalid("Le nom du calendrier est vide.".into()));
    }
    let color = next_color(conn)?;
    let id = insert_calendar(conn, name, color, SOURCE_LOCAL, None)?;
    calendar_get(conn, &id)
}

pub fn calendar_update(conn: &Connection, id: &str, name: &str, color: &str, visible: bool) -> Result<Calendar> {
    check_color(color)?;
    if name.trim().is_empty() {
        return Err(AppError::Invalid("Le nom du calendrier est vide.".into()));
    }
    let n = conn.execute(
        "UPDATE calendars SET name = ?2, color = ?3, visible = ?4 WHERE id = ?1",
        params![id, name.trim(), color, visible as i64],
    )?;
    if n == 0 {
        return Err(AppError::NotFound("calendrier".into()));
    }
    calendar_get(conn, id)
}

pub fn calendar_delete(conn: &Connection, id: &str) -> Result<()> {
    conn.execute("DELETE FROM calendars WHERE id = ?1", [id])?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Événements

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub id: String,
    pub calendar_id: String,
    pub uid: String,
    pub recurrence_id: String,
    pub title: String,
    pub description: String,
    pub location: String,
    pub start: String,
    pub end: Option<String>,
    pub all_day: bool,
    pub rrule: Option<String>,
    pub exdates: Vec<String>,
    pub page_id: Option<String>,
    /// Minutes avant le début ; voir la migration 013.
    #[serde(default)]
    pub reminder: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventInput {
    pub calendar_id: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub location: String,
    pub start: String,
    #[serde(default)]
    pub end: Option<String>,
    #[serde(default)]
    pub all_day: bool,
    #[serde(default)]
    pub rrule: Option<String>,
    #[serde(default)]
    pub page_id: Option<String>,
    #[serde(default)]
    pub reminder: Option<i64>,
}

/// Rappel coupé pour cet événement.
const NO_REMINDER: i64 = -1;

const EVENT_COLS: &str =
    "id, calendar_id, uid, recurrence_id, title, description, location, start, end, all_day, rrule, exdates, page_id, reminder";

fn event_row(r: &Row) -> rusqlite::Result<Event> {
    let ex: String = r.get(11)?;
    Ok(Event {
        id: r.get(0)?,
        calendar_id: r.get(1)?,
        uid: r.get(2)?,
        recurrence_id: r.get(3)?,
        title: r.get(4)?,
        description: r.get(5)?,
        location: r.get(6)?,
        start: r.get(7)?,
        end: r.get(8)?,
        all_day: r.get::<_, i64>(9)? != 0,
        rrule: r.get(10)?,
        exdates: serde_json::from_str(&ex).unwrap_or_default(),
        page_id: r.get(12)?,
        reminder: r.get(13)?,
    })
}

pub fn event_get(conn: &Connection, id: &str) -> Result<Event> {
    conn.query_row(&format!("SELECT {EVENT_COLS} FROM events WHERE id = ?1"), [id], event_row)
        .optional()?
        .ok_or_else(|| AppError::NotFound("événement".into()))
}

fn writable_calendar(conn: &Connection, id: &str) -> Result<()> {
    if calendar_get(conn, id)?.read_only {
        return Err(AppError::Invalid("Ce calendrier est un abonnement : il est en lecture seule.".into()));
    }
    Ok(())
}

fn validate_event(conn: &Connection, e: &EventInput) -> Result<()> {
    if e.title.trim().is_empty() {
        return Err(AppError::Invalid("Le titre de l'événement est vide.".into()));
    }
    check_date(Some(&e.start))?;
    check_date(e.end.as_deref())?;
    if let (Some(s), Some(end)) = (ical::parse_floating(&e.start), e.end.as_deref().and_then(ical::parse_floating)) {
        if end < s {
            return Err(AppError::Invalid("La fin est avant le début.".into()));
        }
    }
    if let Some(r) = &e.rrule {
        let Some(rule) = ical::parse_rrule(r) else {
            return Err(AppError::Invalid("Règle de répétition non prise en charge.".into()));
        };
        // Sans cette vérification, la série n'aurait aucune date et l'événement disparaîtrait.
        if rule.until.zip(ical::parse_floating(&e.start)).is_some_and(|(until, start)| until < start) {
            return Err(AppError::Invalid("La répétition se termine avant l'événement.".into()));
        }
    }
    writable_calendar(conn, &e.calendar_id)?;
    check_page(conn, e.page_id.as_deref())
}

/// Normalise les dates selon « journée entière ». Pour une journée entière, la fin
/// est exclusive (comme en iCalendar) : un événement d'un jour finit le lendemain.
fn normalize(e: &EventInput) -> (String, Option<String>) {
    let s = ical::parse_floating(&e.start).unwrap();
    let start = ical::format_floating(s, e.all_day);
    let end = e.end.as_deref().and_then(ical::parse_floating).map(|d| ical::format_floating(d, e.all_day));
    let end = if e.all_day && end.as_deref().is_none_or(|x| x <= start.as_str()) {
        Some(ical::format_floating(s + Duration::days(1), true))
    } else {
        end
    };
    (start, end)
}

pub fn event_create(conn: &Connection, e: &EventInput) -> Result<Event> {
    validate_event(conn, e)?;
    let (start, end) = normalize(e);
    let id = new_id();
    let now = now_ms();
    conn.execute(
        "INSERT INTO events (id, calendar_id, uid, recurrence_id, title, description, location, start, end, all_day, rrule, exdates, page_id, created_at, updated_at, reminder)
         VALUES (?1, ?2, ?3, '', ?4, ?5, ?6, ?7, ?8, ?9, ?10, '[]', ?11, ?12, ?12, ?13)",
        params![
            id,
            e.calendar_id,
            format!("{id}@carnet"),
            e.title.trim(),
            e.description,
            e.location,
            start,
            end,
            e.all_day as i64,
            e.rrule,
            e.page_id,
            now,
            e.reminder
        ],
    )?;
    event_get(conn, &id)
}

pub fn event_update(conn: &Connection, id: &str, e: &EventInput) -> Result<Event> {
    let old = event_get(conn, id)?;
    writable_calendar(conn, &old.calendar_id)?;
    validate_event(conn, e)?;
    let (start, end) = normalize(e);
    // Même règle à un autre horaire : les dates retirées de la série suivent le décalage.
    // Une règle changée rend les exclusions sans objet.
    let exdates: Vec<String> = if old.rrule != e.rrule {
        vec![]
    } else {
        match (ical::parse_floating(&old.start), ical::parse_floating(&start)) {
            (Some(a), Some(b)) if old.start != start => {
                old.exdates.iter().filter_map(|x| ical::parse_floating(x)).map(|x| ical::format_floating(x + (b - a), e.all_day)).collect()
            }
            _ => old.exdates.clone(),
        }
    };
    conn.execute(
        "UPDATE events SET calendar_id = ?2, title = ?3, description = ?4, location = ?5, start = ?6, end = ?7,
         all_day = ?8, rrule = ?9, page_id = ?10, exdates = ?11, updated_at = ?12, reminder = ?13
         WHERE id = ?1",
        params![
            id,
            e.calendar_id,
            e.title.trim(),
            e.description,
            e.location,
            start,
            end,
            e.all_day as i64,
            e.rrule,
            e.page_id,
            serde_json::to_string(&exdates)?,
            now_ms(),
            e.reminder
        ],
    )?;
    event_get(conn, id)
}

pub fn event_delete(conn: &Connection, id: &str) -> Result<()> {
    let old = event_get(conn, id)?;
    writable_calendar(conn, &old.calendar_id)?;
    conn.execute("DELETE FROM events WHERE id = ?1", [id])?;
    Ok(())
}

/// Remet un événement dans un état antérieur (« Annuler ») : supprimé, il revient avec le même
/// identifiant ; modifié, il reprend ses anciennes valeurs, dates exclues comprises.
pub fn event_restore(conn: &mut Connection, e: &Event, categories: &[String]) -> Result<Event> {
    writable_calendar(conn, &e.calendar_id)?;
    validate_event(
        conn,
        &EventInput {
            calendar_id: e.calendar_id.clone(),
            title: e.title.clone(),
            description: e.description.clone(),
            location: e.location.clone(),
            start: e.start.clone(),
            end: e.end.clone(),
            all_day: e.all_day,
            rrule: e.rrule.clone(),
            page_id: e.page_id.clone(),
            reminder: e.reminder,
        },
    )?;
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO events (id, calendar_id, uid, recurrence_id, title, description, location, start, end, all_day, rrule, exdates, page_id, created_at, updated_at, reminder)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, (SELECT id FROM pages WHERE id = ?13), ?14, ?14, ?15)
         ON CONFLICT(id) DO UPDATE SET
           calendar_id = excluded.calendar_id, title = excluded.title, description = excluded.description,
           location = excluded.location, start = excluded.start, end = excluded.end, all_day = excluded.all_day,
           rrule = excluded.rrule, exdates = excluded.exdates, page_id = excluded.page_id, updated_at = excluded.updated_at,
           reminder = excluded.reminder",
        params![
            e.id,
            e.calendar_id,
            e.uid,
            e.recurrence_id,
            e.title,
            e.description,
            e.location,
            e.start,
            e.end,
            e.all_day as i64,
            e.rrule,
            serde_json::to_string(&e.exdates)?,
            e.page_id,
            now_ms(),
            e.reminder
        ],
    )?;
    crate::categories::set_item_in(&tx, crate::categories::ItemType::Event, &e.id, categories)?;
    tx.commit()?;
    event_get(conn, &e.id)
}

/// Retire une seule occurrence d'une série (ajoute une date d'exclusion).
pub fn event_skip_occurrence(conn: &Connection, id: &str, occurrence: &str) -> Result<Event> {
    let mut ev = event_get(conn, id)?;
    writable_calendar(conn, &ev.calendar_id)?;
    check_date(Some(occurrence))?;
    if !ev.exdates.iter().any(|x| x == occurrence) {
        ev.exdates.push(occurrence.to_string());
    }
    conn.execute(
        "UPDATE events SET exdates = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, serde_json::to_string(&ev.exdates)?, now_ms()],
    )?;
    event_get(conn, id)
}

/// Modifie une seule date d'une série : la date est retirée de la série et devient un
/// événement à part, avec les catégories de la série. Renvoie ce nouvel événement.
pub fn event_detach(conn: &mut Connection, id: &str, occurrence: &str, e: &EventInput) -> Result<Event> {
    if event_get(conn, id)?.rrule.is_none() {
        return Err(AppError::Invalid("Cet événement ne se répète pas.".into()));
    }
    let tx = conn.transaction()?;
    event_skip_occurrence(&tx, id, occurrence)?;
    let single = event_create(&tx, &EventInput { rrule: None, ..e.clone() })?;
    let cats = categories::assignments(&tx, ItemType::Event)?.remove(id).unwrap_or_default();
    categories::set_item_in(&tx, ItemType::Event, &single.id, &cats)?;
    tx.commit()?;
    Ok(single)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Occurrence {
    pub event_id: String,
    pub calendar_id: String,
    pub title: String,
    pub location: String,
    pub start: String,
    pub end: String,
    pub all_day: bool,
    pub recurring: bool,
    pub read_only: bool,
    pub color: String,
    pub page_id: Option<String>,
    pub reminder: Option<i64>,
}

fn default_end(start: NaiveDateTime, all_day: bool) -> NaiveDateTime {
    if all_day { start + Duration::days(1) } else { start + Duration::hours(1) }
}

/// Occurrences des calendriers visibles qui chevauchent [from, to[.
pub fn range(conn: &Connection, from: &str, to: &str) -> Result<Vec<Occurrence>> {
    let (Some(f), Some(t)) = (ical::parse_floating(from), ical::parse_floating(to)) else {
        return Err(AppError::Invalid("Plage de dates invalide.".into()));
    };
    let mut st = conn.prepare(&format!(
        "SELECT {}, c.color, c.source FROM events e JOIN calendars c ON c.id = e.calendar_id WHERE c.visible = 1",
        EVENT_COLS.split(", ").map(|c| format!("e.{c}")).collect::<Vec<_>>().join(", ")
    ))?;
    let rows = st
        .query_map([], |r| Ok((event_row(r)?, r.get::<_, String>(14)?, r.get::<_, String>(15)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    // Occurrences modifiées d'une série : elles remplacent la date d'origine.
    let mut overridden: std::collections::HashSet<(String, String, NaiveDateTime)> = Default::default();
    for (e, _, _) in &rows {
        if let Some(rid) = (!e.recurrence_id.is_empty()).then(|| ical::parse_floating(&e.recurrence_id)).flatten() {
            overridden.insert((e.calendar_id.clone(), e.uid.clone(), rid));
        }
    }

    let mut out = Vec::new();
    for (e, color, source) in rows {
        let Some(s) = ical::parse_floating(&e.start) else { continue };
        let end = e.end.as_deref().and_then(ical::parse_floating).filter(|x| *x > s).unwrap_or_else(|| default_end(s, e.all_day));
        let dur = end - s;
        let rule = e.rrule.as_deref().filter(|_| e.recurrence_id.is_empty()).and_then(ical::parse_rrule);
        let starts: Vec<NaiveDateTime> = match &rule {
            Some(r) => {
                let ex: Vec<NaiveDateTime> = e.exdates.iter().filter_map(|x| ical::parse_floating(x)).collect();
                ical::occurrences(s, dur, r, &ex, f, t)
                    .into_iter()
                    .filter(|d| !overridden.contains(&(e.calendar_id.clone(), e.uid.clone(), *d)))
                    .collect()
            }
            None if s < t && end > f => vec![s],
            None => vec![],
        };
        for o in starts {
            out.push(Occurrence {
                event_id: e.id.clone(),
                calendar_id: e.calendar_id.clone(),
                title: e.title.clone(),
                location: e.location.clone(),
                start: ical::format_floating(o, e.all_day),
                end: ical::format_floating(o + dur, e.all_day),
                all_day: e.all_day,
                recurring: rule.is_some(),
                read_only: source == SOURCE_SUBSCRIPTION,
                color: color.clone(),
                page_id: e.page_id.clone(),
                reminder: e.reminder,
            });
        }
    }
    out.sort_by(|a, b| (!a.all_day, &a.start).cmp(&(!b.all_day, &b.start)));
    Ok(out)
}

// ---------------------------------------------------------------------------
// iCalendar

/// Minuscules sans accents, pour comparer du texte saisi.
fn fold(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars().flat_map(char::to_lowercase) {
        match c {
            'à' | 'â' | 'ä' | 'á' | 'ã' | 'å' => out.push('a'),
            'ç' => out.push('c'),
            'é' | 'è' | 'ê' | 'ë' => out.push('e'),
            'î' | 'ï' | 'í' | 'ì' => out.push('i'),
            'ñ' => out.push('n'),
            'ô' | 'ö' | 'ó' | 'ò' | 'õ' => out.push('o'),
            'û' | 'ü' | 'ù' | 'ú' => out.push('u'),
            'ÿ' | 'ý' => out.push('y'),
            'œ' => out.push_str("oe"),
            'æ' => out.push_str("ae"),
            _ => out.push(c),
        }
    }
    out
}

/// Événements dont le titre, le lieu ou la description contient tous les mots de `query`.
/// Une série donne sa prochaine date. D'abord ce qui vient, du plus proche au plus lointain, puis le passé.
pub fn search(conn: &Connection, query: &str, limit: usize) -> Result<Vec<Occurrence>> {
    let q = fold(query);
    let words: Vec<&str> = q.split_whitespace().collect();
    if words.is_empty() {
        return Ok(vec![]);
    }
    let mut st = conn.prepare(&format!(
        "SELECT {}, c.color, c.source FROM events e JOIN calendars c ON c.id = e.calendar_id",
        EVENT_COLS.split(", ").map(|c| format!("e.{c}")).collect::<Vec<_>>().join(", ")
    ))?;
    let rows = st
        .query_map([], |r| Ok((event_row(r)?, r.get::<_, String>(14)?, r.get::<_, String>(15)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let today = chrono::Local::now().date_naive().and_hms_opt(0, 0, 0).unwrap_or_default();
    let mut found = Vec::new();
    for (e, color, source) in rows {
        let text = fold(&format!("{}\n{}\n{}", e.title, e.location, e.description));
        if !words.iter().all(|w| text.contains(w)) {
            continue;
        }
        let Some(first) = ical::parse_floating(&e.start) else { continue };
        let end = e.end.as_deref().and_then(ical::parse_floating).filter(|x| *x > first).unwrap_or_else(|| default_end(first, e.all_day));
        let dur = end - first;
        let rule = e.rrule.as_deref().filter(|_| e.recurrence_id.is_empty()).and_then(ical::parse_rrule);
        let start = match &rule {
            Some(r) => {
                let ex: Vec<NaiveDateTime> = e.exdates.iter().filter_map(|x| ical::parse_floating(x)).collect();
                let next = ical::occurrences(first, dur, r, &ex, today, today.max(first) + Duration::days(366 * 2)).into_iter().next();
                // Série finie : sa dernière date.
                next.or_else(|| ical::occurrences(first, dur, r, &ex, first, today).pop()).unwrap_or(first)
            }
            None => first,
        };
        found.push((
            start + dur <= today,
            (start - today).num_seconds().abs(),
            Occurrence {
                event_id: e.id,
                calendar_id: e.calendar_id,
                title: e.title,
                location: e.location,
                start: ical::format_floating(start, e.all_day),
                end: ical::format_floating(start + dur, e.all_day),
                all_day: e.all_day,
                recurring: rule.is_some(),
                read_only: source == SOURCE_SUBSCRIPTION,
                color,
                page_id: e.page_id,
                reminder: e.reminder,
            },
        ));
    }
    found.sort_by_key(|(past, gap, _)| (*past, *gap));
    Ok(found.into_iter().take(limit).map(|(_, _, o)| o).collect())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    pub calendar_id: Option<String>,
    pub events: usize,
    pub tasks: usize,
}

fn insert_ics_events(conn: &Connection, calendar_id: &str, events: &[IcsEvent]) -> Result<usize> {
    let now = now_ms();
    let mut st = conn.prepare(
        "INSERT OR REPLACE INTO events (id, calendar_id, uid, recurrence_id, title, description, location, start, end, all_day, rrule, exdates, page_id, created_at, updated_at, reminder)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, NULL, ?13, ?13, ?14)",
    )?;
    let mut n = 0;
    for e in events {
        // Une règle illisible est ignorée : l'événement reste visible une fois.
        let rrule = e.rrule.as_deref().filter(|r| ical::parse_rrule(r).is_some());
        let id = new_id();
        st.execute(params![
            id,
            calendar_id,
            e.uid,
            e.recurrence_id,
            if e.summary.trim().is_empty() { "(Sans titre)" } else { e.summary.trim() },
            e.description,
            e.location,
            e.start,
            e.end,
            e.all_day as i64,
            rrule,
            serde_json::to_string(&e.exdates)?,
            now,
            e.reminder
        ])?;
        // INSERT OR REPLACE peut remplacer un doublon : on vise la ligne réellement gardée.
        let kept: String = conn.query_row(
            "SELECT id FROM events WHERE calendar_id = ?1 AND uid = ?2 AND recurrence_id = ?3",
            params![calendar_id, e.uid, e.recurrence_id],
            |r| r.get(0),
        )?;
        categories::add_by_names(conn, ItemType::Event, &kept, &e.categories)?;
        n += 1;
    }
    Ok(n)
}

/// Importe le texte d'un .ics : les événements dans un nouveau calendrier,
/// les tâches (VTODO) dans la liste de tâches (mises à jour si déjà importées).
pub fn import_ics(conn: &mut Connection, text: &str, fallback_name: &str) -> Result<ImportReport> {
    let cal = ical::parse(text);
    if cal.events.is_empty() && cal.todos.is_empty() {
        return Err(AppError::Invalid("Aucun événement ni tâche dans ce fichier.".into()));
    }
    let tx = conn.transaction()?;
    let mut report = ImportReport { calendar_id: None, events: 0, tasks: 0 };
    if !cal.events.is_empty() {
        let name = cal.name.clone().filter(|n| !n.trim().is_empty()).unwrap_or_else(|| fallback_name.to_string());
        let color = next_color(&tx)?;
        let id = insert_calendar(&tx, &name, color, SOURCE_IMPORT, None)?;
        report.events = insert_ics_events(&tx, &id, &cal.events)?;
        report.calendar_id = Some(id);
    }
    report.tasks = import_todos(&tx, &cal.todos)?;
    tx.commit()?;
    Ok(report)
}

fn import_todos(conn: &Connection, todos: &[IcsTodo]) -> Result<usize> {
    let now = now_ms();
    let mut n = 0;
    for t in todos {
        let title = if t.summary.trim().is_empty() { "(Sans titre)" } else { t.summary.trim() };
        let existing: Option<String> = conn.query_row("SELECT id FROM tasks WHERE uid = ?1", [&t.uid], |r| r.get(0)).optional()?;
        let id = match existing {
            Some(id) => {
                conn.execute(
                    "UPDATE tasks SET title = ?2, notes = CASE WHEN notes_secret IS NULL THEN ?3 ELSE '' END, done = ?4, priority = ?5, due = ?6, updated_at = ?7,
                     completed_at = CASE WHEN ?4 = 1 THEN COALESCE(completed_at, ?7) ELSE NULL END WHERE id = ?1",
                    params![id, title, t.description, t.completed as i64, t.priority, t.due, now],
                )?;
                id
            }
            None => {
                let pos: f64 = conn.query_row("SELECT COALESCE(MAX(position), 0) + 1 FROM tasks", [], |r| r.get(0))?;
                let id = new_id();
                conn.execute(
                    "INSERT INTO tasks (id, uid, title, notes, done, priority, due, page_id, position, created_at, updated_at, completed_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, ?8, ?9, ?9, ?10)",
                    params![id, t.uid, title, t.description, t.completed as i64, t.priority, t.due, pos, now, t.completed.then_some(now)],
                )?;
                id
            }
        };
        categories::add_by_names(conn, ItemType::Task, &id, &t.categories)?;
        n += 1;
    }
    Ok(n)
}

/// Adresse d'abonnement normalisée (`webcal://` → `https://`). Seuls http et https sont acceptés.
pub fn normalize_url(url: &str) -> Result<String> {
    let u = url.trim();
    let u = if let Some(rest) = u.strip_prefix("webcal://").or_else(|| u.strip_prefix("webcals://")) {
        format!("https://{rest}")
    } else {
        u.to_string()
    };
    if !(u.starts_with("https://") || u.starts_with("http://")) || u.len() < 12 {
        return Err(AppError::Invalid("Adresse invalide : elle doit commencer par https://, http:// ou webcal://".into()));
    }
    Ok(u)
}

/// Crée un abonnement à partir d'un .ics déjà téléchargé.
pub fn subscribe(conn: &mut Connection, url: &str, name: Option<&str>, text: &str) -> Result<Calendar> {
    let cal = ical::parse(text);
    if !text.contains("BEGIN:VCALENDAR") {
        return Err(AppError::Invalid("Cette adresse ne renvoie pas un calendrier iCalendar.".into()));
    }
    let tx = conn.transaction()?;
    let name = name
        .map(str::to_string)
        .filter(|n| !n.trim().is_empty())
        .or(cal.name.clone())
        .unwrap_or_else(|| "Abonnement".into());
    let color = next_color(&tx)?;
    let id = insert_calendar(&tx, &name, color, SOURCE_SUBSCRIPTION, Some(url))?;
    insert_ics_events(&tx, &id, &cal.events)?;
    tx.execute("UPDATE calendars SET refreshed_at = ?2 WHERE id = ?1", params![id, now_ms()])?;
    tx.commit()?;
    calendar_get(conn, &id)
}

/// Remplace les événements d'un abonnement par la version téléchargée.
pub fn refresh_subscription(conn: &mut Connection, id: &str, text: &str) -> Result<Calendar> {
    let c = calendar_get(conn, id)?;
    if c.source != SOURCE_SUBSCRIPTION {
        return Err(AppError::Invalid("Ce calendrier n'est pas un abonnement.".into()));
    }
    if !text.contains("BEGIN:VCALENDAR") {
        return Err(AppError::Invalid("L'adresse ne renvoie plus un calendrier iCalendar.".into()));
    }
    let cal = ical::parse(text);
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM events WHERE calendar_id = ?1", [id])?;
    insert_ics_events(&tx, id, &cal.events)?;
    tx.execute("UPDATE calendars SET refreshed_at = ?2 WHERE id = ?1", params![id, now_ms()])?;
    tx.commit()?;
    calendar_get(conn, id)
}

/// Produit un .ics avec les calendriers demandés (tous si vide) et, au choix, les tâches.
pub fn export_ics(conn: &Connection, calendar_ids: &[String], include_tasks: bool) -> Result<String> {
    let cals = calendar_list(conn)?;
    let chosen: Vec<&Calendar> = cals.iter().filter(|c| calendar_ids.is_empty() || calendar_ids.contains(&c.id)).collect();
    let mut events = Vec::new();
    for c in &chosen {
        let mut st = conn.prepare(&format!("SELECT {EVENT_COLS} FROM events WHERE calendar_id = ?1 ORDER BY start"))?;
        for e in st.query_map([&c.id], event_row)? {
            let e = e?;
            let cats = categories::names_of(conn, ItemType::Event, &e.id)?;
            events.push(IcsEvent {
                categories: cats,
                uid: e.uid,
                recurrence_id: e.recurrence_id,
                summary: e.title,
                description: e.description,
                location: e.location,
                start: e.start,
                end: e.end,
                all_day: e.all_day,
                rrule: e.rrule,
                exdates: e.exdates,
                reminder: e.reminder.filter(|m| *m != NO_REMINDER),
            });
        }
    }
    let todos: Vec<IcsTodo> = if include_tasks {
        task_list(conn)?
            .into_iter()
            .map(|t| {
                Ok(IcsTodo {
                    categories: categories::names_of(conn, ItemType::Task, &t.id)?,
                    uid: t.uid,
                    summary: t.title,
                    description: t.notes,
                    due: t.due,
                    completed: t.done,
                    priority: t.priority,
                })
            })
            .collect::<Result<Vec<_>>>()?
    } else {
        vec![]
    };
    let name = if chosen.len() == 1 && !include_tasks { chosen[0].name.clone() } else { "Carnet".to_string() };
    Ok(ical::write(&name, &events, &todos))
}
