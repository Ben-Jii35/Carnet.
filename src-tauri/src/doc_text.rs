//! Texte des documents joints, pour la recherche : Word, Excel, PowerPoint, OpenDocument et fichiers texte.
//! Lecture seule et sans mise en forme. Un document illisible donne un texte vide, jamais une erreur :
//! il reste joint à la page, on ne peut simplement pas chercher dedans.

use std::io::{Cursor, Read};

/// Au-delà, le fichier n'est pas lu : la recherche n'y gagnerait rien.
const MAX_FILE: usize = 40 * 1024 * 1024;
/// Taille décompressée lue par partie d'archive (une archive piégée peut se dilater sans fin).
const MAX_PART: u64 = 24 * 1024 * 1024;
const MAX_PARTS: usize = 400;
/// Texte gardé par fichier, en caractères.
const MAX_TEXT: usize = 400_000;

const PLAIN: &[&str] = &["txt", "md", "markdown", "csv", "tsv", "log", "json", "xml", "yml", "yaml", "ini", "srt"];
const OFFICE: &[&str] = &["docx", "docm", "xlsx", "xlsm", "pptx", "odt", "ods", "odp"];

pub fn is_readable(ext: &str) -> bool {
    PLAIN.contains(&ext) || OFFICE.contains(&ext)
}

/// Texte d'un document selon son extension (en minuscules). Vide s'il n'y a rien à lire.
pub fn extract(ext: &str, bytes: &[u8]) -> String {
    if bytes.len() > MAX_FILE {
        return String::new();
    }
    let text = if PLAIN.contains(&ext) {
        plain(bytes)
    } else if OFFICE.contains(&ext) {
        office(bytes).unwrap_or_default()
    } else {
        String::new()
    };
    tidy(&text)
}

fn tidy(text: &str) -> String {
    let mut out = String::new();
    for line in text.lines() {
        let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if !line.is_empty() {
            out.push_str(&line);
            out.push('\n');
        }
    }
    out.trim_end().chars().take(MAX_TEXT).collect()
}

/// UTF-8 (avec ou sans marque), sinon UTF-16 signalé par sa marque, sinon l'encodage de Windows en français.
fn plain(bytes: &[u8]) -> String {
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return char::decode_utf16(rest.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]]))).map(|c| c.unwrap_or(' ')).collect();
    }
    match std::str::from_utf8(bytes) {
        Ok(s) => s.trim_start_matches('\u{feff}').to_string(),
        // Un fichier binaire renommé en .txt n'a rien à apporter.
        Err(_) if bytes.contains(&0) => String::new(),
        Err(_) => bytes.iter().map(|&b| b as char).collect(),
    }
}

fn office(bytes: &[u8]) -> Option<String> {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).ok()?;
    let mut names: Vec<String> = zip.file_names().filter(|n| is_content(n)).map(String::from).collect();
    // « slide10 » après « slide9 ».
    names.sort_by_key(|n| (n.trim_end_matches(".xml").trim_end_matches(|c: char| c.is_ascii_digit()).to_string(), number(n)));
    let mut out = String::new();
    for name in names.iter().take(MAX_PARTS) {
        let mut xml = Vec::new();
        let Ok(f) = zip.by_name(name) else { continue };
        if f.take(MAX_PART).read_to_end(&mut xml).is_err() {
            continue;
        }
        out.push_str(&xml_text(&String::from_utf8_lossy(&xml)));
        out.push('\n');
        if out.len() > MAX_TEXT * 4 {
            break;
        }
    }
    Some(out)
}

fn number(name: &str) -> u32 {
    let digits: String = name.trim_end_matches(".xml").chars().rev().take_while(char::is_ascii_digit).collect();
    digits.chars().rev().collect::<String>().parse().unwrap_or(0)
}

/// Parties qui portent du texte lisible. Les cellules d'Excel sont presque toutes dans `sharedStrings`.
fn is_content(name: &str) -> bool {
    let in_dir = |dir: &str, start: &str| name.strip_prefix(dir).is_some_and(|n| n.starts_with(start) && n.ends_with(".xml") && !n.contains('/'));
    matches!(name, "word/document.xml" | "word/footnotes.xml" | "word/endnotes.xml" | "word/comments.xml" | "xl/sharedStrings.xml" | "content.xml")
        || in_dir("word/", "header")
        || in_dir("word/", "footer")
        || in_dir("xl/worksheets/", "sheet")
        || in_dir("ppt/slides/", "slide")
        || in_dir("ppt/notesSlides/", "notesSlide")
}

/// Texte entre les balises. Fin de paragraphe, de cellule ou de ligne : retour à la ligne. Les formules et
/// les numéros internes des cellules d'Excel sont laissés de côté.
fn xml_text(xml: &str) -> String {
    let mut out = String::new();
    let mut rest = xml;
    // Dans une feuille Excel, `<v>` est un numéro de texte partagé ou un nombre : inutile à la recherche.
    let mut skip: Option<&str> = None;
    while let Some(open) = rest.find('<') {
        if skip.is_none() {
            unescape(&rest[..open], &mut out);
        }
        let after = &rest[open + 1..];
        let Some(close) = after.find('>') else { break };
        let tag = &after[..close];
        let closing = tag.starts_with('/');
        let name = tag.trim_start_matches('/').split([' ', '/', '\t', '\n', '\r']).next().unwrap_or("");
        let local = name.rsplit(':').next().unwrap_or(name);
        match skip {
            Some(s) if closing && s == name => skip = None,
            Some(_) => {}
            None if !closing && !tag.ends_with('/') && matches!(name, "v" | "f" | "w:instrText" | "w:delText") => skip = Some(name),
            None => match local {
                "tab" | "s" if !closing => out.push(' '),
                "br" | "line-break" if !closing => out.push('\n'),
                "p" | "h" | "si" | "row" | "tr" | "table-row" | "is" if closing => out.push('\n'),
                "tc" | "table-cell" if closing => out.push(' '),
                _ => {}
            },
        }
        rest = &after[close + 1..];
    }
    out
}

pub(crate) fn unescape(s: &str, out: &mut String) {
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        let Some(end) = rest[i..].find(';').filter(|e| *e <= 10) else {
            out.push('&');
            rest = &rest[i + 1..];
            continue;
        };
        let name = &rest[i + 1..i + end];
        let c = match name {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            _ => name
                .strip_prefix("#x")
                .and_then(|h| u32::from_str_radix(h, 16).ok())
                .or_else(|| name.strip_prefix('#').and_then(|d| d.parse().ok()))
                .and_then(char::from_u32),
        };
        out.extend(c);
        rest = &rest[i + end + 1..];
    }
    out.push_str(rest);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn zip_of(parts: &[(&str, &str)]) -> Vec<u8> {
        let mut z = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, body) in parts {
            z.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(body.as_bytes()).unwrap();
        }
        z.finish().unwrap().into_inner()
    }

    #[test]
    fn reads_word_paragraphs_without_field_codes() {
        let doc = zip_of(&[
            ("word/document.xml", r#"<w:document><w:p><w:r><w:t>Contrat d&#8217;entretien</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Dupr&#xE9; </w:t><w:tab/><w:t>&amp; Fils</w:t></w:r><w:r><w:instrText>PAGE 3</w:instrText></w:r></w:p></w:document>"#),
            ("word/styles.xml", "<w:styles><w:name>Invisible</w:name></w:styles>"),
        ]);
        assert_eq!(extract("docx", &doc), "Contrat d’entretien\nDupré & Fils");
    }

    #[test]
    fn reads_excel_texts_not_numbers_nor_formulas() {
        let sheet = r#"<worksheet><row><c t="s"><v>0</v></c><c><f>SUM(A1)</f><v>12</v></c><c t="inlineStr"><is><t>Direct</t></is></c></row></worksheet>"#;
        let x = zip_of(&[("xl/sharedStrings.xml", "<sst><si><t>Loyer</t></si><si><r><t>Char</t></r><r><t>ges</t></r></si></sst>"), ("xl/worksheets/sheet1.xml", sheet)]);
        assert_eq!(extract("xlsx", &x), "Loyer\nCharges\nDirect");
    }

    #[test]
    fn slides_follow_their_number() {
        let slide = |t: &str| format!("<p:sld><a:p><a:r><a:t>{t}</a:t></a:r></a:p></p:sld>");
        let (a, b, c) = (slide("un"), slide("deux"), slide("dix"));
        let p = zip_of(&[("ppt/slides/slide10.xml", &c), ("ppt/slides/slide2.xml", &b), ("ppt/slides/slide1.xml", &a)]);
        assert_eq!(extract("pptx", &p), "un\ndeux\ndix");
    }

    #[test]
    fn plain_text_in_any_usual_encoding() {
        assert_eq!(extract("txt", "\u{feff}Été\n\n  2026 ".as_bytes()), "Été\n2026");
        assert_eq!(extract("csv", b"\xC9t\xE9;1"), "Été;1");
        assert_eq!(extract("txt", &[0xFF, 0xFE, b'O', 0, b'K', 0]), "OK");
        assert_eq!(extract("txt", &[1, 0, 200]), "");
    }

    #[test]
    fn a_broken_or_unknown_file_is_just_empty() {
        assert_eq!(extract("docx", b"pas une archive"), "");
        assert_eq!(extract("exe", b"MZ"), "");
        assert_eq!(extract("docx", &zip_of(&[("word/document.xml", "<w:p><w:t>coup")])), "");
    }
}
