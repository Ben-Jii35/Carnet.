//! Lecture d'un classeur Excel (.xlsx) pour en faire des bases de données : les valeurs telles
//! qu'Excel les a calculées, sans mise en forme ni formule. Les dates sortent en `AAAA-MM-JJ`.

use crate::doc_text::unescape;
use crate::error::{AppError, Result};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Cursor, Read};

const MAX_FILE: u64 = 40 * 1024 * 1024;
/// Taille décompressée lue par partie (une archive piégée peut se dilater sans fin).
const MAX_PART: u64 = 200 * 1024 * 1024;
const MAX_ROWS: usize = 50_000;
const MAX_COLS: usize = 200;

#[derive(Debug, Serialize, PartialEq)]
pub struct Sheet {
    pub name: String,
    pub rows: Vec<Vec<String>>,
}

enum Token<'a> {
    Open { name: &'a str, attrs: &'a str, empty: bool },
    Close(&'a str),
    Text(&'a str),
}

/// Balises et textes dans l'ordre, sans préfixe d'espace de noms.
fn tokens(xml: &str) -> impl Iterator<Item = Token<'_>> {
    let mut rest = xml;
    std::iter::from_fn(move || loop {
        if rest.is_empty() {
            return None;
        }
        if let Some(after) = rest.strip_prefix('<') {
            if let Some(end) = after.strip_prefix("![CDATA[").and_then(|a| a.find("]]>").map(|i| (&a[..i], &a[i + 3..]))) {
                rest = end.1;
                return Some(Token::Text(end.0));
            }
            let close = after.find('>')?;
            let tag = &after[..close];
            rest = &after[close + 1..];
            if tag.starts_with(['?', '!']) {
                continue;
            }
            let local = |n: &'_ str| n.rfind(':').map_or(0, |i| i + 1);
            if let Some(n) = tag.strip_prefix('/') {
                let n = n.trim();
                return Some(Token::Close(&n[local(n)..]));
            }
            let empty = tag.ends_with('/');
            let tag = tag.trim_end_matches('/');
            let cut = tag.find(char::is_whitespace).unwrap_or(tag.len());
            let n = &tag[..cut];
            return Some(Token::Open { name: &n[local(n)..], attrs: &tag[cut..], empty });
        }
        let end = rest.find('<').unwrap_or(rest.len());
        let text = &rest[..end];
        rest = &rest[end..];
        return Some(Token::Text(text));
    })
}

fn attr(attrs: &str, name: &str) -> Option<String> {
    let mut rest = attrs;
    loop {
        let eq = rest.find('=')?;
        let key = rest[..eq].trim();
        let after = rest[eq + 1..].trim_start();
        let quote = after.chars().next().filter(|c| matches!(c, '"' | '\''))?;
        let end = after[1..].find(quote)? + 1;
        if key == name {
            let mut out = String::new();
            unescape(&after[1..end], &mut out);
            return Some(out);
        }
        rest = &after[end + 1..];
    }
}

/// Colonne d'une adresse comme `AB12`, à partir de 0.
fn column(address: &str) -> Option<usize> {
    let n = address.bytes().take_while(u8::is_ascii_alphabetic).fold(0usize, |n, b| n.saturating_mul(26).saturating_add((b.to_ascii_uppercase() - b'A' + 1) as usize));
    n.checked_sub(1)
}

#[derive(Clone, Copy, PartialEq)]
enum Style {
    Plain,
    Date,
    Time,
}

/// Un format de date contient j, m, a, h ou s hors guillemets et crochets (`[Rouge]`, `"mètres"`).
fn style_of(code: &str) -> Style {
    let (mut date, mut time) = (false, false);
    let mut chars = code.chars();
    while let Some(c) = chars.next() {
        match c {
            '"' => while chars.next().is_some_and(|c| c != '"') {},
            '[' => while chars.next().is_some_and(|c| c != ']') {},
            '\\' | '_' | '*' => drop(chars.next()),
            ';' => break,
            'd' | 'D' | 'y' | 'Y' | 'j' | 'J' | 'a' => date = true,
            'h' | 'H' | 's' => time = true,
            'G' | 'g' if code.to_ascii_lowercase().contains("general") => return Style::Plain,
            _ => {}
        }
    }
    match (date, time) {
        (true, _) => Style::Date,
        (false, true) => Style::Time,
        _ if code.trim_matches(|c| c == '/' || c == '-' || c == ' ').chars().all(|c| c == 'm' || c == 'M') && !code.is_empty() => Style::Date,
        _ => Style::Plain,
    }
}

fn builtin(id: u32) -> Style {
    match id {
        14..=17 | 22 | 27..=31 | 34..=36 | 50..=58 => Style::Date,
        18..=21 | 32 | 33 | 45..=47 => Style::Time,
        _ => Style::Plain,
    }
}

/// Format de chaque style de cellule (`s="3"` → 4e).
fn styles(xml: &str) -> Vec<Style> {
    let mut custom = HashMap::new();
    let mut out = vec![];
    let mut cells = false;
    for t in tokens(xml) {
        match t {
            Token::Open { name: "numFmt", attrs, .. } => {
                if let (Some(id), Some(code)) = (attr(attrs, "numFmtId").and_then(|i| i.parse::<u32>().ok()), attr(attrs, "formatCode")) {
                    custom.insert(id, style_of(&code));
                }
            }
            Token::Open { name: "cellXfs", .. } => cells = true,
            Token::Close("cellXfs") => cells = false,
            Token::Open { name: "xf", attrs, .. } if cells => {
                let id = attr(attrs, "numFmtId").and_then(|i| i.parse().ok()).unwrap_or(0);
                out.push(custom.get(&id).copied().unwrap_or_else(|| builtin(id)));
            }
            _ => {}
        }
    }
    out
}

/// Textes partagés entre les cellules. Les annotations phonétiques (`rPh`) n'en font pas partie.
fn shared(xml: &str) -> Vec<String> {
    let mut out = vec![];
    let mut item = String::new();
    let (mut text, mut phonetic) = (false, false);
    for t in tokens(xml) {
        match t {
            Token::Open { name: "si", empty, .. } => {
                item.clear();
                if empty {
                    out.push(String::new());
                }
            }
            Token::Close("si") => out.push(std::mem::take(&mut item)),
            Token::Open { name: "rPh", empty, .. } => phonetic = !empty,
            Token::Close("rPh") => phonetic = false,
            Token::Open { name: "t", empty, .. } => text = !empty,
            Token::Close("t") => text = false,
            Token::Text(s) if text && !phonetic => unescape(s, &mut item),
            _ => {}
        }
    }
    out
}

/// Nombre de jours depuis le 30/12/1899 (ou le 1/1/1904) → date, et heure s'il y en a une.
fn date(serial: f64, style: Style, base_1904: bool) -> Option<String> {
    let minutes = ((serial - serial.floor()) * 1440.0).round() as i64;
    let (extra, minutes) = (minutes / 1440, minutes % 1440);
    let clock = format!("{:02}:{:02}", minutes / 60, minutes % 60);
    if style == Style::Time {
        return Some(clock);
    }
    let days = serial.floor() as i64 + extra + if base_1904 { 1462 } else { 0 };
    // Excel compte un 29 février 1900 qui n'a pas existé.
    let days = if days < 60 { days + 1 } else { days };
    let day = chrono::NaiveDate::from_ymd_opt(1899, 12, 30)?.checked_add_signed(chrono::Duration::try_days(days)?)?;
    let day = day.format("%Y-%m-%d").to_string();
    Some(if minutes == 0 { day } else { format!("{day} {clock}") })
}

/// `0.1 + 0.2` est écrit `0.30000000000000004` dans le fichier, et 0,3 à l'écran.
fn number(raw: &str) -> String {
    match raw.parse::<f64>() {
        Ok(n) if n.is_finite() => {
            let short: f64 = format!("{n:.14e}").parse().unwrap_or(n);
            short.to_string()
        }
        _ => raw.to_string(),
    }
}

fn sheet(xml: &str, shared: &[String], styles: &[Style], base_1904: bool) -> Vec<Vec<String>> {
    let mut rows: Vec<Vec<String>> = vec![];
    let mut row: Vec<String> = vec![];
    let (mut col, mut kind, mut style) = (0usize, String::new(), Style::Plain);
    let (mut raw, mut reading, mut next) = (String::new(), false, 0usize);
    for t in tokens(xml) {
        match t {
            Token::Open { name: "row", empty, .. } => {
                (row, next) = (vec![], 0);
                if empty {
                    continue;
                }
            }
            Token::Close("row") => {
                rows.push(std::mem::take(&mut row));
                if rows.len() >= MAX_ROWS {
                    break;
                }
            }
            Token::Open { name: "c", attrs, empty } => {
                col = attr(attrs, "r").as_deref().and_then(column).unwrap_or(next);
                next = col + 1;
                kind = attr(attrs, "t").unwrap_or_default();
                style = attr(attrs, "s").and_then(|s| s.parse::<usize>().ok()).and_then(|i| styles.get(i).copied()).unwrap_or(Style::Plain);
                raw.clear();
                reading = false;
                if empty {
                    kind.clear();
                }
            }
            Token::Open { name: "v" | "t", empty, .. } => reading = !empty,
            Token::Close("v" | "t") => reading = false,
            Token::Text(s) if reading => unescape(s, &mut raw),
            Token::Close("c") if col < MAX_COLS && !raw.is_empty() => {
                let value = match kind.as_str() {
                    "s" => raw.trim().parse::<usize>().ok().and_then(|i| shared.get(i)).cloned().unwrap_or_default(),
                    "b" => if raw.trim() == "1" { "VRAI" } else { "FAUX" }.to_string(),
                    // Une erreur (#N/A) n'est pas une valeur.
                    "e" => String::new(),
                    "str" | "inlineStr" => raw.clone(),
                    "d" => raw.get(..10).unwrap_or(&raw).to_string(),
                    _ if style != Style::Plain => raw.trim().parse().ok().and_then(|n| date(n, style, base_1904)).unwrap_or_else(|| raw.clone()),
                    _ => number(raw.trim()),
                };
                if row.len() <= col {
                    row.resize(col + 1, String::new());
                }
                row[col] = value;
            }
            _ => {}
        }
    }
    rows
}

/// Retire les lignes vides, les colonnes vides de gauche et de droite, et égalise les lignes.
fn tidy(mut rows: Vec<Vec<String>>) -> Vec<Vec<String>> {
    let full = |c: &String| !c.trim().is_empty();
    rows.retain(|r| r.iter().any(full));
    let left = rows.iter().filter_map(|r| r.iter().position(full)).min().unwrap_or(0);
    let right = rows.iter().filter_map(|r| r.iter().rposition(full)).max().map_or(0, |i| i + 1);
    for r in &mut rows {
        r.resize(right, String::new());
        r.drain(..left.min(right));
    }
    rows
}

/// Feuilles visibles et non vides du classeur.
pub fn read(bytes: &[u8]) -> Result<Vec<Sheet>> {
    let bad = || AppError::Invalid("Classeur Excel illisible (attendu : .xlsx, sans mot de passe)".into());
    if bytes.len() as u64 > MAX_FILE {
        return Err(AppError::Invalid("Classeur trop gros (40 Mo au plus)".into()));
    }
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| bad())?;
    let mut part = |name: &str| -> Option<String> {
        let mut out = Vec::new();
        zip.by_name(name.trim_start_matches('/')).ok()?.take(MAX_PART).read_to_end(&mut out).ok()?;
        Some(String::from_utf8_lossy(&out).into_owned())
    };
    let book = part("xl/workbook.xml").ok_or_else(bad)?;
    let mut targets = HashMap::new();
    for t in tokens(&part("xl/_rels/workbook.xml.rels").ok_or_else(bad)?) {
        if let Token::Open { name: "Relationship", attrs, .. } = t {
            if let (Some(id), Some(to)) = (attr(attrs, "Id"), attr(attrs, "Target")) {
                targets.insert(id, if to.starts_with('/') { to } else { format!("xl/{to}") });
            }
        }
    }
    let shared = part("xl/sharedStrings.xml").map(|x| shared(&x)).unwrap_or_default();
    let styles = part("xl/styles.xml").map(|x| styles(&x)).unwrap_or_default();
    let mut found = vec![];
    let mut base_1904 = false;
    for t in tokens(&book) {
        match t {
            Token::Open { name: "workbookPr", attrs, .. } => base_1904 = attr(attrs, "date1904").is_some_and(|v| v == "1" || v == "true"),
            Token::Open { name: "sheet", attrs, .. } if attr(attrs, "state").is_none_or(|s| s == "visible") => {
                if let (Some(name), Some(id)) = (attr(attrs, "name"), attr(attrs, "r:id")) {
                    found.push((name, id));
                }
            }
            _ => {}
        }
    }
    let mut out = vec![];
    for (name, id) in found {
        let Some(xml) = targets.get(&id).and_then(|t| part(t)) else { continue };
        let rows = tidy(sheet(&xml, &shared, &styles, base_1904));
        if !rows.is_empty() {
            out.push(Sheet { name, rows });
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn book(parts: &[(&str, &str)]) -> Vec<u8> {
        let mut z = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, body) in parts {
            z.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(body.as_bytes()).unwrap();
        }
        z.finish().unwrap().into_inner()
    }

    #[test]
    fn reads_values_as_excel_shows_them() {
        let rels = r#"<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet3.xml"/></Relationships>"#;
        let bytes = book(&[
            ("xl/workbook.xml", r#"<?xml version="1.0"?><workbook><sheets><sheet name="Dépenses &amp; co" sheetId="1" r:id="rId1"/><sheet name="Cachée" state="hidden" r:id="rId2"/><sheet name="Vide" r:id="rId3"/></sheets></workbook>"#),
            ("xl/_rels/workbook.xml.rels", rels),
            ("xl/sharedStrings.xml", r#"<sst><si><t>Nom</t></si><si><r><t>Prix </t></r><r><t>TTC</t></r></si><si><t>Pomme &lt;bio&gt;</t><rPh><t>ポ</t></rPh></si></sst>"#),
            ("xl/styles.xml", r##"<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00 &quot;dollars&quot;"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="22"/><xf numFmtId="20"/></cellXfs></styleSheet>"##),
            ("xl/worksheets/sheet1.xml", r#"<worksheet><sheetData><row r="1"/><row r="2"><c r="B2" t="s"><v>0</v></c><c r="C2" t="s"><v>1</v></c><c r="D2" t="inlineStr"><is><t>Le</t></is></c><c r="E2"/></row>
              <row r="4"><c r="B4" t="s"><v>2</v></c><c r="C4" s="2"><f>1+1</f><v>0.30000000000000004</v></c><c r="D4" s="1"><v>46386</v></c><c r="F4" t="b"><v>1</v></c></row>
              <row r="5"><c r="B5" t="str"><f>A1</f><v>Poire</v></c><c r="C5" t="e"><v>#N/A</v></c><c r="D5" s="3"><v>46386.75</v></c><c r="F5" s="4"><v>0.5</v></c></row></sheetData></worksheet>"#),
            ("xl/worksheets/sheet2.xml", r#"<worksheet><sheetData><row><c><v>1</v></c></row></sheetData></worksheet>"#),
            ("xl/worksheets/sheet3.xml", r#"<worksheet><sheetData/></worksheet>"#),
        ]);
        let got = read(&bytes).unwrap();
        assert_eq!(got.len(), 1, "feuilles cachées et vides laissées de côté");
        assert_eq!(got[0].name, "Dépenses & co");
        assert_eq!(
            got[0].rows,
            [
                vec!["Nom", "Prix TTC", "Le", "", ""],
                vec!["Pomme <bio>", "0.3", "2026-12-30", "", "VRAI"],
                vec!["Poire", "", "2026-12-30 18:00", "", "12:00"],
            ]
        );
    }

    #[test]
    fn tells_dates_from_numbers() {
        for code in ["dd/mm/yyyy", "d mmm yy", "[$-40C]d mmmm yyyy", "yyyy-mm-dd;@", "mm"] {
            assert!(style_of(code) == Style::Date, "{code}");
        }
        for code in ["General", "0.00", "#,##0 \"jours\"", "[Red]0", "0%", "@", "0\\d"] {
            assert!(style_of(code) == Style::Plain, "{code}");
        }
        assert!(style_of("hh:mm:ss") == Style::Time);
        // 1er janvier 1900 et 1er mars 1900, de part et d'autre du jour qui n'existe pas.
        assert_eq!(date(1.0, Style::Date, false).unwrap(), "1900-01-01");
        assert_eq!(date(61.0, Style::Date, false).unwrap(), "1900-03-01");
        assert_eq!(date(0.0, Style::Date, true).unwrap(), "1904-01-01");
    }

    #[test]
    fn refuses_what_is_not_a_workbook() {
        assert!(read(b"PK pas une archive").is_err());
        assert!(read(&book(&[("autre.xml", "<a/>")])).is_err());
    }
}
