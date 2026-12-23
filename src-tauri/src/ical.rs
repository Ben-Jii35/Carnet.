//! Lecture et écriture de fichiers iCalendar (RFC 5545) et calcul des répétitions.
//!
//! Les dates sont manipulées en heure locale « flottante » :
//! `AAAA-MM-JJ` pour une journée entière, `AAAA-MM-JJTHH:MM:SS` sinon.
//! Les heures UTC (`Z`) et à fuseau (`TZID=`) sont converties vers le fuseau local à l'import.

use chrono::{Datelike, Duration, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc, Weekday};

pub const DATE_FMT: &str = "%Y-%m-%d";
pub const DATETIME_FMT: &str = "%Y-%m-%dT%H:%M:%S";

#[derive(Debug, Clone, Default, PartialEq)]
pub struct IcsEvent {
    pub uid: String,
    pub recurrence_id: String,
    pub summary: String,
    pub description: String,
    pub location: String,
    pub start: String,
    pub end: Option<String>,
    pub all_day: bool,
    pub rrule: Option<String>,
    pub exdates: Vec<String>,
    pub categories: Vec<String>,
    /// Minutes avant le début (première alarme de l'événement).
    pub reminder: Option<i64>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct IcsTodo {
    pub uid: String,
    pub summary: String,
    pub description: String,
    pub due: Option<String>,
    pub completed: bool,
    /// 0 aucune, 1 basse, 2 moyenne, 3 haute.
    pub priority: i64,
    pub categories: Vec<String>,
}

#[derive(Debug, Default)]
pub struct IcsCalendar {
    pub name: Option<String>,
    pub events: Vec<IcsEvent>,
    pub todos: Vec<IcsTodo>,
}

// ---------------------------------------------------------------------------
// Lecture

struct Prop {
    name: String,
    params: Vec<(String, String)>,
    value: String,
}

impl Prop {
    fn param(&self, k: &str) -> Option<&str> {
        self.params.iter().find(|(n, _)| n.eq_ignore_ascii_case(k)).map(|(_, v)| v.as_str())
    }
}

fn unfold(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for raw in text.split('\n') {
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        if let Some(rest) = line.strip_prefix(' ').or_else(|| line.strip_prefix('\t')) {
            if let Some(last) = out.last_mut() {
                last.push_str(rest);
                continue;
            }
        }
        if !line.is_empty() {
            out.push(line.to_string());
        }
    }
    out
}

fn parse_prop(line: &str) -> Option<Prop> {
    // Le séparateur nom/valeur est le premier ':' hors guillemets.
    let mut in_quotes = false;
    let mut colon = None;
    for (i, c) in line.char_indices() {
        match c {
            '"' => in_quotes = !in_quotes,
            ':' if !in_quotes => {
                colon = Some(i);
                break;
            }
            _ => {}
        }
    }
    let colon = colon?;
    let (head, value) = (&line[..colon], &line[colon + 1..]);
    let mut parts = Vec::new();
    let mut cur = String::new();
    in_quotes = false;
    for c in head.chars() {
        match c {
            '"' => in_quotes = !in_quotes,
            ';' if !in_quotes => parts.push(std::mem::take(&mut cur)),
            _ => cur.push(c),
        }
    }
    parts.push(cur);
    let name = parts.remove(0).to_ascii_uppercase();
    let params = parts
        .into_iter()
        .filter_map(|p| p.split_once('=').map(|(k, v)| (k.to_ascii_uppercase(), v.to_string())))
        .collect();
    Some(Prop { name, params, value: value.to_string() })
}

/// Valeurs séparées par des virgules non échappées (`CATEGORIES:a,b\\,c`).
fn split_list(v: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut esc = false;
    for c in v.chars() {
        if esc {
            cur.push('\\');
            cur.push(c);
            esc = false;
        } else if c == '\\' {
            esc = true;
        } else if c == ',' {
            out.push(unescape(&std::mem::take(&mut cur)).trim().to_string());
        } else {
            cur.push(c);
        }
    }
    out.push(unescape(&cur).trim().to_string());
    out.retain(|x| !x.is_empty());
    out
}

pub fn unescape(v: &str) -> String {
    let mut out = String::with_capacity(v.len());
    let mut it = v.chars();
    while let Some(c) = it.next() {
        if c == '\\' {
            match it.next() {
                Some('n') | Some('N') => out.push('\n'),
                Some(o) => out.push(o),
                None => {}
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn tz_to_local(naive: NaiveDateTime, tzid: Option<&str>, utc: bool) -> NaiveDateTime {
    if utc {
        return Utc.from_utc_datetime(&naive).with_timezone(&Local).naive_local();
    }
    if let Some(tz) = tzid.and_then(|t| t.trim_matches('"').parse::<chrono_tz::Tz>().ok()) {
        if let Some(dt) = tz.from_local_datetime(&naive).earliest() {
            return dt.with_timezone(&Local).naive_local();
        }
    }
    naive
}

/// Convertit une valeur de date iCalendar en (date flottante, journée entière).
fn parse_date_value(value: &str, tzid: Option<&str>, is_date_param: bool) -> Option<(String, bool)> {
    let v = value.trim();
    if is_date_param || (v.len() == 8 && !v.contains('T')) {
        let d = NaiveDate::parse_from_str(&v[..8.min(v.len())], "%Y%m%d").ok()?;
        return Some((d.format(DATE_FMT).to_string(), true));
    }
    let utc = v.ends_with('Z');
    let core = v.trim_end_matches('Z');
    let naive = NaiveDateTime::parse_from_str(core, "%Y%m%dT%H%M%S")
        .or_else(|_| NaiveDateTime::parse_from_str(core, "%Y%m%dT%H%M"))
        .ok()?;
    Some((tz_to_local(naive, tzid, utc).format(DATETIME_FMT).to_string(), false))
}

fn prop_date(p: &Prop) -> Option<(String, bool)> {
    let is_date = p.param("VALUE").is_some_and(|v| v.eq_ignore_ascii_case("DATE"));
    parse_date_value(&p.value, p.param("TZID"), is_date)
}

/// Durée iCalendar (`P1D`, `PT1H30M`, `P2W`, `-PT15M`).
pub fn parse_duration(v: &str) -> Option<Duration> {
    let (neg, rest) = match v.strip_prefix('-') {
        Some(r) => (true, r),
        None => (false, v.strip_prefix('+').unwrap_or(v)),
    };
    let rest = rest.strip_prefix('P')?;
    let mut total = Duration::zero();
    let mut num = String::new();
    let mut in_time = false;
    for c in rest.chars() {
        match c {
            '0'..='9' => num.push(c),
            'T' => in_time = true,
            _ => {
                let n: i64 = num.parse().ok()?;
                num.clear();
                total += match (c, in_time) {
                    ('W', _) => Duration::weeks(n),
                    ('D', _) => Duration::days(n),
                    ('H', true) => Duration::hours(n),
                    ('M', true) => Duration::minutes(n),
                    ('S', true) => Duration::seconds(n),
                    _ => return None,
                };
            }
        }
    }
    Some(if neg { -total } else { total })
}

pub fn parse_floating(s: &str) -> Option<NaiveDateTime> {
    NaiveDateTime::parse_from_str(s, DATETIME_FMT)
        .ok()
        .or_else(|| NaiveDate::parse_from_str(s, DATE_FMT).ok().map(|d| d.and_time(NaiveTime::MIN)))
}

pub fn format_floating(dt: NaiveDateTime, all_day: bool) -> String {
    if all_day {
        dt.date().format(DATE_FMT).to_string()
    } else {
        dt.format(DATETIME_FMT).to_string()
    }
}

/// Rappel le plus lointain : quatre semaines avant.
const MAX_REMINDER: i64 = 28 * 24 * 60;

/// Analyse un fichier .ics. Les composants inconnus (VTIMEZONE…) sont ignorés.
pub fn parse(text: &str) -> IcsCalendar {
    let mut cal = IcsCalendar::default();
    let mut stack: Vec<String> = Vec::new();
    let mut ev: Option<IcsEvent> = None;
    let mut todo: Option<IcsTodo> = None;
    let mut duration: Option<Duration> = None;
    let mut status_done = false;

    for line in unfold(text) {
        let Some(p) = parse_prop(&line) else { continue };
        match p.name.as_str() {
            "BEGIN" => {
                let comp = p.value.trim().to_ascii_uppercase();
                // On ne lit que les propriétés directes de VEVENT / VTODO.
                if stack.len() == 1 && comp == "VEVENT" {
                    ev = Some(IcsEvent::default());
                    duration = None;
                } else if stack.len() == 1 && comp == "VTODO" {
                    todo = Some(IcsTodo::default());
                    status_done = false;
                }
                stack.push(comp);
                continue;
            }
            "END" => {
                let comp = stack.pop().unwrap_or_default();
                if stack.len() == 1 && comp == "VEVENT" {
                    if let Some(mut e) = ev.take() {
                        if e.end.is_none() {
                            if let (Some(d), Some(s)) = (duration, parse_floating(&e.start)) {
                                e.end = Some(format_floating(s + d, e.all_day));
                            }
                        }
                        if !e.start.is_empty() {
                            if e.uid.is_empty() {
                                e.uid = crate::util::new_id();
                            }
                            cal.events.push(e);
                        }
                    }
                } else if stack.len() == 1 && comp == "VTODO" {
                    if let Some(mut t) = todo.take() {
                        t.completed |= status_done;
                        if t.uid.is_empty() {
                            t.uid = crate::util::new_id();
                        }
                        cal.todos.push(t);
                    }
                }
                continue;
            }
            _ => {}
        }
        let depth_ok = stack.len() == 2;
        // Alarme d'un événement : la première donne le rappel, si elle se compte depuis le début.
        if let (Some(e), Some("VALARM"), 3, "TRIGGER") = (ev.as_mut(), stack.last().map(String::as_str), stack.len(), p.name.as_str()) {
            if e.reminder.is_none() && !p.param("RELATED").is_some_and(|r| r.eq_ignore_ascii_case("END")) {
                e.reminder = parse_duration(p.value.trim()).map(|d| -d.num_minutes()).filter(|m| *m != -1 && (-24 * 60..=MAX_REMINDER).contains(m));
            }
        }
        if stack.len() == 1 && p.name == "X-WR-CALNAME" {
            cal.name = Some(unescape(&p.value));
        }
        if let (Some(e), true) = (ev.as_mut(), depth_ok) {
            match p.name.as_str() {
                "UID" => e.uid = p.value.trim().to_string(),
                "SUMMARY" => e.summary = unescape(&p.value),
                "DESCRIPTION" => e.description = unescape(&p.value),
                "LOCATION" => e.location = unescape(&p.value),
                "DTSTART" => {
                    if let Some((d, all)) = prop_date(&p) {
                        e.start = d;
                        e.all_day = all;
                    }
                }
                "DTEND" => e.end = prop_date(&p).map(|(d, _)| d),
                "DURATION" => duration = parse_duration(p.value.trim()),
                "RRULE" => e.rrule = Some(p.value.trim().to_string()),
                "CATEGORIES" => e.categories.extend(split_list(&p.value)),
                "RECURRENCE-ID" => e.recurrence_id = prop_date(&p).map(|(d, _)| d).unwrap_or_default(),
                "EXDATE" => {
                    let is_date = p.param("VALUE").is_some_and(|v| v.eq_ignore_ascii_case("DATE"));
                    for v in p.value.split(',') {
                        if let Some((d, _)) = parse_date_value(v, p.param("TZID"), is_date) {
                            e.exdates.push(d);
                        }
                    }
                }
                _ => {}
            }
        } else if let (Some(t), true) = (todo.as_mut(), depth_ok) {
            match p.name.as_str() {
                "UID" => t.uid = p.value.trim().to_string(),
                "SUMMARY" => t.summary = unescape(&p.value),
                "DESCRIPTION" => t.description = unescape(&p.value),
                "DUE" => t.due = prop_date(&p).map(|(d, _)| d),
                "CATEGORIES" => t.categories.extend(split_list(&p.value)),
                "STATUS" => status_done = p.value.trim().eq_ignore_ascii_case("COMPLETED"),
                "COMPLETED" => t.completed = true,
                "PRIORITY" => {
                    t.priority = match p.value.trim().parse::<i64>().unwrap_or(0) {
                        1..=4 => 3,
                        5 => 2,
                        6..=9 => 1,
                        _ => 0,
                    }
                }
                _ => {}
            }
        }
    }
    cal
}

// ---------------------------------------------------------------------------
// Écriture

pub fn escape(v: &str) -> String {
    v.replace('\\', "\\\\")
        .replace(';', "\\;")
        .replace(',', "\\,")
        .replace("\r\n", "\\n")
        .replace('\n', "\\n")
}

/// Plie une ligne à 75 octets sans couper un caractère UTF-8.
fn fold(line: &str, out: &mut String) {
    let mut count = 0;
    for c in line.chars() {
        let n = c.len_utf8();
        if count + n > 75 {
            out.push_str("\r\n ");
            count = 1;
        }
        out.push(c);
        count += n;
    }
    out.push_str("\r\n");
}

fn date_prop(name: &str, value: &str, all_day: bool) -> String {
    match parse_floating(value) {
        Some(dt) if all_day => format!("{name};VALUE=DATE:{}", dt.format("%Y%m%d")),
        Some(dt) => {
            // Heure locale → UTC, pour être lue correctement partout.
            let utc = Local
                .from_local_datetime(&dt)
                .earliest()
                .map(|d| d.with_timezone(&Utc).naive_utc())
                .unwrap_or(dt);
            format!("{name}:{}Z", utc.format("%Y%m%dT%H%M%S"))
        }
        None => format!("{name}:{value}"),
    }
}

pub fn write(name: &str, events: &[IcsEvent], todos: &[IcsTodo]) -> String {
    let stamp = Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
    let mut lines: Vec<String> = vec![
        "BEGIN:VCALENDAR".into(),
        "VERSION:2.0".into(),
        "PRODID:-//Carnet//Carnet//FR".into(),
        "CALSCALE:GREGORIAN".into(),
        format!("X-WR-CALNAME:{}", escape(name)),
    ];
    for e in events {
        lines.push("BEGIN:VEVENT".into());
        lines.push(format!("UID:{}", e.uid));
        lines.push(format!("DTSTAMP:{stamp}"));
        if !e.recurrence_id.is_empty() {
            lines.push(date_prop("RECURRENCE-ID", &e.recurrence_id, e.all_day));
        }
        lines.push(date_prop("DTSTART", &e.start, e.all_day));
        if let Some(end) = &e.end {
            lines.push(date_prop("DTEND", end, e.all_day));
        }
        lines.push(format!("SUMMARY:{}", escape(&e.summary)));
        if !e.description.is_empty() {
            lines.push(format!("DESCRIPTION:{}", escape(&e.description)));
        }
        if !e.location.is_empty() {
            lines.push(format!("LOCATION:{}", escape(&e.location)));
        }
        if let Some(r) = &e.rrule {
            lines.push(format!("RRULE:{r}"));
        }
        for x in &e.exdates {
            lines.push(date_prop("EXDATE", x, e.all_day));
        }
        if !e.categories.is_empty() {
            lines.push(format!("CATEGORIES:{}", e.categories.iter().map(|c| escape(c)).collect::<Vec<_>>().join(",")));
        }
        if let Some(m) = e.reminder {
            lines.push("BEGIN:VALARM".into());
            lines.push("ACTION:DISPLAY".into());
            lines.push(format!("DESCRIPTION:{}", escape(&e.summary)));
            lines.push(format!("TRIGGER:{}PT{}M", if m > 0 { "-" } else { "" }, m.abs()));
            lines.push("END:VALARM".into());
        }
        lines.push("END:VEVENT".into());
    }
    for t in todos {
        lines.push("BEGIN:VTODO".into());
        lines.push(format!("UID:{}", t.uid));
        lines.push(format!("DTSTAMP:{stamp}"));
        lines.push(format!("SUMMARY:{}", escape(&t.summary)));
        if !t.description.is_empty() {
            lines.push(format!("DESCRIPTION:{}", escape(&t.description)));
        }
        if let Some(d) = &t.due {
            lines.push(date_prop("DUE", d, !d.contains('T')));
        }
        let prio = match t.priority {
            3 => 1,
            2 => 5,
            1 => 9,
            _ => 0,
        };
        if prio > 0 {
            lines.push(format!("PRIORITY:{prio}"));
        }
        if !t.categories.is_empty() {
            lines.push(format!("CATEGORIES:{}", t.categories.iter().map(|c| escape(c)).collect::<Vec<_>>().join(",")));
        }
        lines.push(format!("STATUS:{}", if t.completed { "COMPLETED" } else { "NEEDS-ACTION" }));
        lines.push("END:VTODO".into());
    }
    lines.push("END:VCALENDAR".into());
    let mut out = String::new();
    for l in lines {
        fold(&l, &mut out);
    }
    out
}

// ---------------------------------------------------------------------------
// Répétitions (RRULE)

#[derive(Debug, Clone, Copy, PartialEq)]
enum Freq {
    Daily,
    Weekly,
    Monthly,
    Yearly,
}

#[derive(Debug, Clone)]
pub struct RRule {
    freq: Freq,
    interval: i64,
    count: Option<usize>,
    pub until: Option<NaiveDateTime>,
    by_day: Vec<(i64, Weekday)>,
    by_month_day: Vec<i64>,
    by_month: Vec<u32>,
    by_set_pos: Vec<i64>,
}

fn weekday(s: &str) -> Option<Weekday> {
    Some(match s {
        "MO" => Weekday::Mon,
        "TU" => Weekday::Tue,
        "WE" => Weekday::Wed,
        "TH" => Weekday::Thu,
        "FR" => Weekday::Fri,
        "SA" => Weekday::Sat,
        "SU" => Weekday::Sun,
        _ => return None,
    })
}

pub fn parse_rrule(s: &str) -> Option<RRule> {
    let mut r = RRule {
        freq: Freq::Daily,
        interval: 1,
        count: None,
        until: None,
        by_day: vec![],
        by_month_day: vec![],
        by_month: vec![],
        by_set_pos: vec![],
    };
    let mut has_freq = false;
    for part in s.trim().trim_start_matches("RRULE:").split(';') {
        let Some((k, v)) = part.split_once('=') else { continue };
        match k.to_ascii_uppercase().as_str() {
            "FREQ" => {
                r.freq = match v.to_ascii_uppercase().as_str() {
                    "DAILY" => Freq::Daily,
                    "WEEKLY" => Freq::Weekly,
                    "MONTHLY" => Freq::Monthly,
                    "YEARLY" => Freq::Yearly,
                    _ => return None, // HOURLY etc. : non pris en charge
                };
                has_freq = true;
            }
            "INTERVAL" => r.interval = v.parse::<i64>().ok().filter(|n| *n > 0).unwrap_or(1),
            "COUNT" => r.count = v.parse().ok(),
            "UNTIL" => r.until = parse_date_value(v, None, false).and_then(|(d, _)| parse_floating(&d)).map(|d| {
                // Une date seule inclut toute la journée.
                if v.len() == 8 { d + Duration::days(1) - Duration::seconds(1) } else { d }
            }),
            "BYDAY" => {
                for d in v.split(',') {
                    let d = d.trim().to_ascii_uppercase();
                    let (num, wd) = d.split_at(d.len().saturating_sub(2));
                    if let Some(w) = weekday(wd) {
                        r.by_day.push((num.parse().unwrap_or(0), w));
                    }
                }
            }
            "BYMONTHDAY" => r.by_month_day = v.split(',').filter_map(|x| x.trim().parse().ok()).collect(),
            "BYMONTH" => r.by_month = v.split(',').filter_map(|x| x.trim().parse().ok()).collect(),
            "BYSETPOS" => r.by_set_pos = v.split(',').filter_map(|x| x.trim().parse().ok()).collect(),
            _ => {}
        }
    }
    has_freq.then_some(r)
}

fn days_in_month(y: i32, m: u32) -> u32 {
    let (ny, nm) = if m == 12 { (y + 1, 1) } else { (y, m + 1) };
    NaiveDate::from_ymd_opt(ny, nm, 1)
        .and_then(|d| d.pred_opt())
        .map(|d| d.day())
        .unwrap_or(28)
}

/// Jours d'un mois retenus par BYMONTHDAY / BYDAY, ou le jour de départ.
fn month_candidates(r: &RRule, y: i32, m: u32, start: NaiveDate) -> Vec<NaiveDate> {
    let dim = days_in_month(y, m);
    let mut out = Vec::new();
    if !r.by_month_day.is_empty() {
        for &md in &r.by_month_day {
            let day = if md > 0 { md } else { dim as i64 + 1 + md };
            if day >= 1 && day <= dim as i64 {
                if let Some(d) = NaiveDate::from_ymd_opt(y, m, day as u32) {
                    if r.by_day.is_empty() || r.by_day.iter().any(|(_, w)| *w == d.weekday()) {
                        out.push(d);
                    }
                }
            }
        }
    } else if !r.by_day.is_empty() {
        for &(n, w) in &r.by_day {
            let days: Vec<NaiveDate> = (1..=dim)
                .filter_map(|d| NaiveDate::from_ymd_opt(y, m, d))
                .filter(|d| d.weekday() == w)
                .collect();
            if n == 0 {
                out.extend(days);
            } else {
                let idx = if n > 0 { n - 1 } else { days.len() as i64 + n };
                if idx >= 0 && (idx as usize) < days.len() {
                    out.push(days[idx as usize]);
                }
            }
        }
    } else if let Some(d) = NaiveDate::from_ymd_opt(y, m, start.day()) {
        out.push(d);
    }
    out
}

fn add_months(y: i32, m: u32, k: i64) -> (i32, u32) {
    let total = y as i64 * 12 + (m as i64 - 1) + k;
    ((total.div_euclid(12)) as i32, (total.rem_euclid(12) + 1) as u32)
}

fn period_candidates(r: &RRule, start: NaiveDate, k: i64) -> Vec<NaiveDate> {
    let mut c: Vec<NaiveDate> = match r.freq {
        Freq::Daily => {
            let d = start + Duration::days(k * r.interval);
            let ok_day = r.by_day.is_empty() || r.by_day.iter().any(|(_, w)| *w == d.weekday());
            let ok_md = r.by_month_day.is_empty()
                || r.by_month_day.iter().any(|&md| {
                    let dim = days_in_month(d.year(), d.month()) as i64;
                    (if md > 0 { md } else { dim + 1 + md }) == d.day() as i64
                });
            if ok_day && ok_md { vec![d] } else { vec![] }
        }
        Freq::Weekly => {
            let monday = start - Duration::days(start.weekday().num_days_from_monday() as i64)
                + Duration::weeks(k * r.interval);
            if r.by_day.is_empty() {
                vec![monday + Duration::days(start.weekday().num_days_from_monday() as i64)]
            } else {
                r.by_day
                    .iter()
                    .map(|(_, w)| monday + Duration::days(w.num_days_from_monday() as i64))
                    .collect()
            }
        }
        Freq::Monthly => {
            let (y, m) = add_months(start.year(), start.month(), k * r.interval);
            month_candidates(r, y, m, start)
        }
        Freq::Yearly => {
            let y = start.year() + (k * r.interval) as i32;
            let months: Vec<u32> = if r.by_month.is_empty() { vec![start.month()] } else { r.by_month.clone() };
            if r.by_month.is_empty() && r.by_day.is_empty() && r.by_month_day.is_empty() {
                NaiveDate::from_ymd_opt(y, start.month(), start.day()).into_iter().collect()
            } else {
                months.iter().flat_map(|&m| month_candidates(r, y, m, start)).collect()
            }
        }
    };
    if !r.by_month.is_empty() && r.freq != Freq::Yearly {
        c.retain(|d| r.by_month.contains(&d.month()));
    }
    c.sort();
    c.dedup();
    if !r.by_set_pos.is_empty() {
        let n = c.len() as i64;
        let picked: Vec<NaiveDate> = r
            .by_set_pos
            .iter()
            .filter_map(|&p| {
                let i = if p > 0 { p - 1 } else { n + p };
                (i >= 0 && i < n).then(|| c[i as usize])
            })
            .collect();
        c = picked;
        c.sort();
    }
    c
}

/// Débuts des occurrences d'une série qui commencent avant `to` et finissent après `from`.
/// `duration` est la durée d'une occurrence. Le premier événement compte toujours.
pub fn occurrences(
    start: NaiveDateTime,
    duration: Duration,
    rrule: &RRule,
    exdates: &[NaiveDateTime],
    from: NaiveDateTime,
    to: NaiveDateTime,
) -> Vec<NaiveDateTime> {
    let mut out = Vec::new();
    let time = start.time();
    let mut emitted = 0usize;
    // Garde-fou : ~270 ans en quotidien.
    for k in 0..100_000i64 {
        let cands = period_candidates(rrule, start.date(), k);
        let mut past_end = false;
        for d in cands {
            let dt = d.and_time(time);
            if dt < start {
                continue;
            }
            if rrule.until.is_some_and(|u| dt > u) || dt >= to {
                past_end = true;
                break;
            }
            if let Some(c) = rrule.count {
                if emitted >= c {
                    return out;
                }
            }
            emitted += 1;
            if dt + duration > from && !exdates.contains(&dt) {
                out.push(dt);
            }
        }
        if past_end || out.len() > 2000 {
            break;
        }
        // Sans candidat possible (ex. 31 février chaque année), on finit par sortir.
        if k > 0 && rrule.count.is_some_and(|c| emitted >= c) {
            break;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dt(s: &str) -> NaiveDateTime {
        parse_floating(s).unwrap()
    }

    #[test]
    fn parses_events_and_todos() {
        let ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:Perso\r\nBEGIN:VTIMEZONE\r\nTZID:Europe/Paris\r\nBEGIN:STANDARD\r\nDTSTART:19701025T030000\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n\
BEGIN:VEVENT\r\nUID:a@x\r\nSUMMARY:Réunion\\, équipe\r\nDESCRIPTION:Ligne 1\\nLigne 2 tr\r\n ès longue\r\nDTSTART;VALUE=DATE:20250310\r\nDTEND;VALUE=DATE:20250312\r\nBEGIN:VALARM\r\nSUMMARY:pas moi\r\nEND:VALARM\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:b@x\r\nSUMMARY:Sport\r\nDTSTART:20250310T180000\r\nDURATION:PT1H30M\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\nEXDATE:20250312T180000\r\nEND:VEVENT\r\n\
BEGIN:VTODO\r\nUID:t@x\r\nSUMMARY:Payer\r\nCATEGORIES:Maison, Banque\r\nDUE;VALUE=DATE:20250315\r\nPRIORITY:1\r\nSTATUS:COMPLETED\r\nEND:VTODO\r\nEND:VCALENDAR\r\n";
        let c = parse(ics);
        assert_eq!(c.name.as_deref(), Some("Perso"));
        assert_eq!(c.events.len(), 2);
        let a = &c.events[0];
        assert_eq!(a.summary, "Réunion, équipe");
        assert_eq!(a.description, "Ligne 1\nLigne 2 très longue");
        assert!(a.all_day);
        assert_eq!(a.start, "2025-03-10");
        assert_eq!(a.end.as_deref(), Some("2025-03-12"));
        let b = &c.events[1];
        assert_eq!(b.end.as_deref(), Some("2025-03-10T19:30:00"));
        assert_eq!(b.exdates, vec!["2025-03-12T18:00:00".to_string()]);
        assert_eq!(c.todos[0].priority, 3);
        assert_eq!(c.todos[0].categories, vec!["Maison".to_string(), "Banque".to_string()]);
        assert!(c.todos[0].completed);
        assert_eq!(c.todos[0].due.as_deref(), Some("2025-03-15"));
    }

    #[test]
    fn converts_utc_and_tzid_to_local() {
        let ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:z\nDTSTART:20250701T120000Z\nEND:VEVENT\nBEGIN:VEVENT\nUID:p\nDTSTART;TZID=Europe/Paris:20250701T140000\nEND:VEVENT\nEND:VCALENDAR";
        let c = parse(ics);
        let expected = Utc.with_ymd_and_hms(2025, 7, 1, 12, 0, 0).unwrap().with_timezone(&Local).naive_local();
        assert_eq!(c.events[0].start, expected.format(DATETIME_FMT).to_string());
        // 14 h à Paris en été = 12 h UTC.
        assert_eq!(c.events[1].start, c.events[0].start);
    }

    #[test]
    fn roundtrip_write_parse() {
        let e = IcsEvent {
            uid: "u1".into(),
            summary: "Dîner; chez Léa, 20 h — une très longue ligne qui dépasse soixante-quinze octets sans problème".into(),
            description: "a\nb".into(),
            start: "2025-05-01".into(),
            end: Some("2025-05-02".into()),
            all_day: true,
            rrule: Some("FREQ=YEARLY".into()),
            categories: vec!["Famille".into(), "Fêtes, anniversaires".into()],
            ..Default::default()
        };
        let t = IcsTodo { uid: "t1".into(), summary: "Acheter".into(), due: Some("2025-05-03".into()), priority: 2, ..Default::default() };
        let text = write("Mon carnet", &[e.clone()], &[t.clone()]);
        assert!(text.lines().all(|l| l.len() <= 76));
        let c = parse(&text);
        assert_eq!(c.events[0], e);
        assert_eq!(c.todos[0], t);
        assert_eq!(c.name.as_deref(), Some("Mon carnet"));
    }

    #[test]
    fn timed_roundtrip_keeps_local_time() {
        let e = IcsEvent { uid: "u".into(), summary: "x".into(), start: "2025-11-05T09:30:00".into(), end: Some("2025-11-05T10:00:00".into()), ..Default::default() };
        let c = parse(&write("c", &[e.clone()], &[]));
        assert_eq!(c.events[0].start, e.start);
        assert_eq!(c.events[0].end, e.end);
    }

    #[test]
    fn weekly_with_exdate_and_count() {
        let r = parse_rrule("FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5").unwrap();
        let occ = occurrences(dt("2025-03-10T18:00:00"), Duration::hours(1), &r, &[dt("2025-03-12T18:00:00")], dt("2025-03-01"), dt("2025-04-30"));
        let s: Vec<String> = occ.iter().map(|d| d.format("%m-%d").to_string()).collect();
        assert_eq!(s, vec!["03-10", "03-17", "03-19", "03-24"]);
    }

    #[test]
    fn monthly_rules() {
        let last_fri = parse_rrule("FREQ=MONTHLY;BYDAY=-1FR").unwrap();
        let occ = occurrences(dt("2025-01-31T10:00:00"), Duration::hours(1), &last_fri, &[], dt("2025-01-01"), dt("2025-04-01"));
        assert_eq!(occ.iter().map(|d| d.day()).collect::<Vec<_>>(), vec![31, 28, 28]);

        let day31 = parse_rrule("FREQ=MONTHLY").unwrap();
        let occ = occurrences(dt("2025-01-31"), Duration::days(1), &day31, &[], dt("2025-01-01"), dt("2025-06-01"));
        assert_eq!(occ.iter().map(|d| d.month()).collect::<Vec<_>>(), vec![1, 3, 5]);

        let last_workday = parse_rrule("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1").unwrap();
        let occ = occurrences(dt("2025-01-31"), Duration::days(1), &last_workday, &[], dt("2025-02-01"), dt("2025-03-01"));
        assert_eq!(occ, vec![dt("2025-02-28")]);
    }

    #[test]
    fn yearly_until_and_interval() {
        let r = parse_rrule("FREQ=YEARLY;UNTIL=20280101").unwrap();
        let occ = occurrences(dt("2024-02-29"), Duration::days(1), &r, &[], dt("2020-01-01"), dt("2040-01-01"));
        assert_eq!(occ, vec![dt("2024-02-29")]);
        let r = parse_rrule("FREQ=DAILY;INTERVAL=3;UNTIL=20250110T235959Z").unwrap();
        let occ = occurrences(dt("2025-01-01T08:00:00"), Duration::hours(1), &r, &[], dt("2025-01-01"), dt("2025-12-01"));
        assert_eq!(occ.len(), 4);
        // Une occurrence qui commence avant la plage mais la chevauche est gardée.
        let r = parse_rrule("FREQ=WEEKLY").unwrap();
        let occ = occurrences(dt("2025-01-06"), Duration::days(3), &r, &[], dt("2025-01-14"), dt("2025-01-15"));
        assert_eq!(occ, vec![dt("2025-01-13")]);
        assert!(parse_rrule("FREQ=HOURLY").is_none());
    }

    #[test]
    fn durations() {
        assert_eq!(parse_duration("PT1H30M"), Some(Duration::minutes(90)));
        assert_eq!(parse_duration("P1W"), Some(Duration::weeks(1)));
        assert_eq!(parse_duration("P1DT2H"), Some(Duration::hours(26)));
        assert_eq!(parse_duration("-PT15M"), Some(Duration::minutes(-15)));
    }
}
