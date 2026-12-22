//! Correcteur orthographique de Carnet : dictionnaires Hunspell embarqués, 100 % hors ligne.
//! Il ne dépend pas du système : WebView2 (Windows) ne sait corriger que dans une langue,
//! celle de Windows, et ne permet pas d'en changer.

use spellbook::Dictionary;
use std::collections::HashSet;
use std::sync::OnceLock;

struct Embedded {
    id: &'static str,
    aff: &'static str,
    dic: &'static str,
    loaded: OnceLock<Option<Dictionary>>,
}

macro_rules! embedded {
    ($id:literal) => {
        Embedded {
            id: $id,
            aff: include_str!(concat!("../dictionaries/", $id, "/index.aff")),
            dic: include_str!(concat!("../dictionaries/", $id, "/index.dic")),
            loaded: OnceLock::new(),
        }
    };
}

static DICTIONARIES: [Embedded; 4] = [embedded!("fr"), embedded!("en-US"), embedded!("en-GB"), embedded!("es")];

const MAX_SUGGESTIONS: usize = 5;

/// Dictionnaires demandés, chargés à la première utilisation. Les langues inconnues sont ignorées.
fn dictionaries(langs: &[String]) -> Vec<&'static Dictionary> {
    langs
        .iter()
        .filter_map(|l| DICTIONARIES.iter().find(|d| d.id == l))
        .filter_map(|d| {
            d.loaded
                .get_or_init(|| Dictionary::new(d.aff, d.dic).map_err(|e| log::error!("Dictionnaire {} illisible : {e}", d.id)).ok())
                .as_ref()
        })
        .collect()
}

/// Les dictionnaires n'utilisent que l'apostrophe droite et le trait d'union simple.
fn normalize(word: &str) -> String {
    word.replace(['’', 'ʼ'], "'").replace('\u{2011}', "-")
}

fn accepted(dicts: &[&Dictionary], personal: &HashSet<String>, word: &str) -> bool {
    personal.contains(&word.to_lowercase()) || dicts.iter().any(|d| d.check(word))
}

/// Mots refusés par tous les dictionnaires choisis et absents du dictionnaire personnel.
pub fn misspelled(langs: &[String], personal: &[String], words: Vec<String>) -> Vec<String> {
    let dicts = dictionaries(langs);
    if dicts.is_empty() {
        return Vec::new();
    }
    let personal: HashSet<String> = personal.iter().map(|w| normalize(w).to_lowercase()).collect();
    words
        .into_iter()
        .filter(|raw| {
            let word = normalize(raw);
            if accepted(&dicts, &personal, &word) {
                return false;
            }
            // Mot composé absent des dictionnaires (« client-serveur », « l'API ») : chaque partie compte.
            let parts: Vec<&str> = word.split(['-', '\'']).collect();
            parts.len() < 2 || !parts.iter().all(|p| p.chars().count() < 2 || accepted(&dicts, &personal, p))
        })
        .collect()
}

/// Corrections proposées, en alternant les dictionnaires pour que chaque langue ait sa chance.
pub fn suggest(langs: &[String], word: &str) -> Vec<String> {
    let curly = word.contains('’');
    let word = normalize(word);
    let lists: Vec<Vec<String>> = dictionaries(langs)
        .iter()
        .map(|d| {
            let mut out = Vec::new();
            d.suggest(&word, &mut out);
            out
        })
        .collect();
    let mut out: Vec<String> = Vec::new();
    for i in 0..lists.iter().map(Vec::len).max().unwrap_or(0) {
        for s in lists.iter().filter_map(|l| l.get(i)) {
            let s = if curly { s.replace('\'', "’") } else { s.clone() };
            if !out.contains(&s) {
                out.push(s);
            }
        }
    }
    out.truncate(MAX_SUGGESTIONS);
    out
}

/// Ajoute un mot au dictionnaire personnel (trié, sans doublon).
pub fn add_word(personal: &mut Vec<String>, word: &str) {
    let word = word.trim();
    if word.is_empty() || personal.iter().any(|w| w.to_lowercase() == word.to_lowercase()) {
        return;
    }
    personal.push(word.to_string());
    personal.sort_by_key(|w| w.to_lowercase());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    fn bad(langs: &[&str], words: &[&str]) -> Vec<String> {
        misspelled(&list(langs), &[], list(words))
    }

    #[test]
    fn every_dictionary_loads() {
        for d in &DICTIONARIES {
            assert_eq!(dictionaries(&[d.id.to_string()]).len(), 1, "{}", d.id);
        }
    }

    #[test]
    fn french_with_apostrophes_and_hyphens() {
        let ok = ["l'école", "l’école", "aujourd’hui", "arrive-t-il", "L’État", "ÉCOLE", "client-serveur"];
        assert_eq!(bad(&["fr"], &ok), Vec::<String>::new());
        assert_eq!(bad(&["fr"], &["collones", "propiété", "colonnes", "l’ecole"]), ["collones", "propiété", "l’ecole"]);
    }

    #[test]
    fn a_word_is_accepted_by_any_chosen_language() {
        assert_eq!(bad(&["fr"], &["meeting", "through"]), ["through"]);
        assert!(bad(&["fr", "en-US"], &["through", "colonnes"]).is_empty());
        assert_eq!(bad(&["en-US"], &["colour", "color"]), ["colour"]);
        assert_eq!(bad(&["en-GB"], &["colour", "color"]), ["color"]);
        assert_eq!(bad(&["es"], &["corazon", "corazón"]), ["corazon"]);
    }

    #[test]
    fn unknown_or_missing_language_flags_nothing() {
        assert!(bad(&[], &["zzzz"]).is_empty());
        assert!(bad(&["xx"], &["zzzz"]).is_empty());
    }

    #[test]
    fn suggestions_keep_the_typographic_apostrophe() {
        assert!(suggest(&list(&["fr"]), "collones").contains(&"colonnes".to_string()));
        assert!(suggest(&list(&["fr"]), "l’ecole").iter().any(|s| s == "l’école"));
        assert!(suggest(&list(&["fr", "en-US"]), "recieve").contains(&"receive".to_string()));
    }

    #[test]
    fn personal_words_ignore_case_and_duplicates() {
        let mut p = Vec::new();
        for w in ["Tauri", "tauri", " ", "DBSoft"] {
            add_word(&mut p, w);
        }
        assert_eq!(p, ["DBSoft", "Tauri"]);
        assert!(misspelled(&list(&["fr"]), &p, list(&["tauri", "dbsoft", "l’Tauri"])).is_empty());
    }
}
