//! Page découpée en blocs numérotés, écrits en Markdown, pour la conversation avec l'IA.
//!
//! Le numéro d'un bloc est son rang dans le document (à partir de 1) : l'interface s'en
//! sert pour appliquer les modifications demandées par le modèle au bon endroit.

use serde_json::Value;

/// Blocs que le Markdown ne sait pas représenter : le modèle peut les déplacer ou les
/// supprimer, jamais les réécrire. La même liste existe côté interface (`pageEdits.ts`).
const PROTECTED: &[&str] = &["image", "fileBlock", "pdfBlock", "databaseBlock", "canvasBlock", "embed", "details", "tableOfContents", "columns"];

fn ty(n: &Value) -> &str {
    n.get("type").and_then(Value::as_str).unwrap_or("")
}

fn children(n: &Value) -> &[Value] {
    n.get("content").and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

fn attr<'a>(n: &'a Value, name: &str) -> &'a str {
    n.get("attrs").and_then(|a| a.get(name)).and_then(Value::as_str).unwrap_or("")
}

fn is_protected(n: &Value) -> bool {
    PROTECTED.contains(&ty(n)) || children(n).iter().any(is_protected)
}

/// Un élément par bloc de premier niveau, dans l'ordre du document.
pub fn numbered(doc: &Value) -> Vec<String> {
    children(doc)
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let lock = if is_protected(n) { "(protégé) " } else { "" };
            format!("[{}] {lock}{}", i + 1, block(n))
        })
        .collect()
}

fn text_with_marks(n: &Value) -> String {
    let text = n.get("text").and_then(Value::as_str).unwrap_or("");
    let core = text.trim();
    let marks = n.get("marks").and_then(Value::as_array);
    let Some(marks) = marks.filter(|_| !core.is_empty()) else { return text.to_string() };
    // Les espaces restent hors des marques : « ** gras** » ne serait pas reconnu.
    let start = text.len() - text.trim_start().len();
    let (before, after) = (&text[..start], &text[start + core.len()..]);
    let mut out = core.to_string();
    let has = |name: &str| marks.iter().any(|m| ty(m) == name);
    for (mark, sign) in [("code", "`"), ("strike", "~~"), ("underline", "++"), ("highlight", "=="), ("italic", "*"), ("bold", "**")] {
        if has(mark) {
            out = format!("{sign}{out}{sign}");
        }
    }
    if let Some(link) = marks.iter().find(|m| ty(m) == "link") {
        out = format!("[{out}]({})", attr(link, "href"));
    }
    format!("{before}{out}{after}")
}

fn inline(n: &Value) -> String {
    children(n)
        .iter()
        .map(|c| match ty(c) {
            "text" => text_with_marks(c),
            "hardBreak" => "  \n".into(),
            "pageLink" => match attr(c, "anchor") {
                "" => format!("[[{}]]", attr(c, "label")),
                a => format!("[[{}#{a}]]", attr(c, "label")),
            },
            "inlineMath" => format!("${}$", attr(c, "latex")),
            _ => inline(c),
        })
        .collect()
}

fn blocks(n: &Value, sep: &str) -> String {
    children(n).iter().map(block).collect::<Vec<_>>().join(sep)
}

/// Préfixe la première ligne par `first` et aligne les suivantes dessous.
fn hang(first: &str, body: &str) -> String {
    let pad = " ".repeat(if first.starts_with("- ") { 2 } else { first.len() });
    let lines: Vec<String> = body
        .lines()
        .enumerate()
        .map(|(i, l)| match (i, l) {
            (0, l) => format!("{first}{l}"),
            (_, "") => String::new(),
            (_, l) => format!("{pad}{l}"),
        })
        .collect();
    if lines.is_empty() { first.trim_end().to_string() } else { lines.join("\n") }
}

fn list(n: &Value, marker: impl Fn(usize, &Value) -> String) -> String {
    children(n).iter().enumerate().map(|(i, item)| hang(&marker(i, item), &blocks(item, "\n"))).collect::<Vec<_>>().join("\n")
}

fn quote(body: &str) -> String {
    body.lines().map(|l| if l.is_empty() { ">".into() } else { format!("> {l}") }).collect::<Vec<_>>().join("\n")
}

fn table(n: &Value) -> String {
    let mut out = Vec::new();
    for (i, row) in children(n).iter().enumerate() {
        let cells: Vec<String> = children(row).iter().map(|c| blocks(c, " ").replace("  \n", " ").replace('\n', " ").replace('|', "\\|")).collect();
        out.push(format!("| {} |", cells.join(" | ")));
        if i == 0 {
            out.push(format!("|{}", " --- |".repeat(cells.len())));
        }
    }
    out.join("\n")
}

fn block(n: &Value) -> String {
    match ty(n) {
        "heading" => {
            let level = n.pointer("/attrs/level").and_then(Value::as_u64).unwrap_or(1).clamp(1, 6) as usize;
            format!("{} {}", "#".repeat(level), inline(n))
        }
        "bulletList" => list(n, |_, _| "- ".into()),
        "orderedList" => {
            let start = n.pointer("/attrs/start").and_then(Value::as_u64).unwrap_or(1) as usize;
            list(n, |i, _| format!("{}. ", start + i))
        }
        "taskList" => list(n, |_, item| {
            let done = item.pointer("/attrs/checked").and_then(Value::as_bool).unwrap_or(false);
            format!("- [{}] ", if done { 'x' } else { ' ' })
        }),
        "blockquote" => quote(&blocks(n, "\n\n")),
        "callout" => {
            let kind = match attr(n, "variant") {
                "conseil" => "TIP",
                "attention" => "WARNING",
                "danger" => "DANGER",
                _ => "NOTE",
            };
            quote(&format!("[!{kind}]\n{}", blocks(n, "\n\n")))
        }
        "codeBlock" => format!("```{}\n{}\n```", attr(n, "language"), inline(n)),
        "horizontalRule" => "---".into(),
        "table" => table(n),
        "blockMath" => format!("$$\n{}\n$$", attr(n, "latex")),
        "image" => format!("Image : {}", attr(n, "alt")),
        "fileBlock" => format!("Fichier : {}", attr(n, "name")),
        "pdfBlock" => format!("PDF : {}", attr(n, "name")),
        // Le nom seulement : son contenu est donné à part, par `ai_pages`.
        "databaseBlock" => format!("Base de données : {}", attr(n, "label")),
        "canvasBlock" => format!("{} : {}", if attr(n, "kind") == "mindmap" { "Carte mentale" } else { "Dessin" }, attr(n, "label")),
        "embed" => format!("Contenu intégré : {}", attr(n, "url")),
        "tableOfContents" => "Table des matières".into(),
        "details" => format!("Bloc dépliable : {}", blocks(n, "\n")),
        "columns" => format!("Colonnes côte à côte :\n\n{}", blocks(n, "\n\n|||\n\n")),
        "detailsContent" | "column" => blocks(n, "\n\n"),
        _ => inline(n),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn p(t: &str) -> Value {
        json!({ "type": "paragraph", "content": [{ "type": "text", "text": t }] })
    }

    #[test]
    fn numbers_every_top_level_block() {
        let doc = json!({ "type": "doc", "content": [
            { "type": "heading", "attrs": { "level": 2 }, "content": [{ "type": "text", "text": "Courses" }] },
            { "type": "paragraph" },
            { "type": "bulletList", "content": [
                { "type": "listItem", "content": [p("Pain"), { "type": "bulletList", "content": [{ "type": "listItem", "content": [p("complet")] }] }] },
                { "type": "listItem", "content": [p("Lait")] },
            ] },
            { "type": "taskList", "content": [{ "type": "taskItem", "attrs": { "checked": true }, "content": [p("Payer")] }] },
            { "type": "image", "attrs": { "alt": "ticket", "fileId": "abc" } },
        ] });
        assert_eq!(
            numbered(&doc),
            vec!["[1] ## Courses", "[2] ", "[3] - Pain\n  - complet\n- Lait", "[4] - [x] Payer", "[5] (protégé) Image : ticket"]
        );
    }

    #[test]
    fn keeps_marks_links_tables_and_callouts() {
        let doc = json!({ "type": "doc", "content": [
            { "type": "paragraph", "content": [
                { "type": "text", "text": "très ", "marks": [{ "type": "bold" }] },
                { "type": "pageLink", "attrs": { "label": "Budget" } },
                { "type": "text", "text": " site", "marks": [{ "type": "link", "attrs": { "href": "https://a.fr" } }] },
            ] },
            { "type": "table", "content": [
                { "type": "tableRow", "content": [{ "type": "tableHeader", "content": [p("A|B")] }, { "type": "tableHeader", "content": [p("C")] }] },
                { "type": "tableRow", "content": [{ "type": "tableCell", "content": [p("1")] }, { "type": "tableCell", "content": [p("2")] }] },
            ] },
            { "type": "callout", "attrs": { "variant": "attention" }, "content": [p("Fragile"), { "type": "image", "attrs": {} }] },
        ] });
        let b = numbered(&doc);
        assert_eq!(b[0], "[1] **très** [[Budget]] [site](https://a.fr)");
        assert_eq!(b[1], "[2] | A\\|B | C |\n| --- | --- |\n| 1 | 2 |");
        assert!(b[2].starts_with("[3] (protégé) > [!WARNING]\n> Fragile"));
    }

    #[test]
    fn keeps_columns_apart_and_protected() {
        let col = |t: &str| json!({ "type": "column", "attrs": { "width": 1 }, "content": [p(t), p("fin")] });
        let doc = json!({ "type": "doc", "content": [{ "type": "columns", "content": [col("Pour"), col("Contre")] }] });
        assert_eq!(numbered(&doc), vec!["[1] (protégé) Colonnes côte à côte :\n\nPour\n\nfin\n\n|||\n\nContre\n\nfin"]);
    }
}
