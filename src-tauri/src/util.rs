use std::time::{SystemTime, UNIX_EPOCH};

/// Horodatage en millisecondes depuis l'époque Unix.
pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Nouvel identifiant UUID v7 (triable dans le temps).
pub fn new_id() -> String {
    uuid::Uuid::now_v7().to_string()
}

/// Décode une chaîne encodée avec `encodeURIComponent`.
pub fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    #[test]
    fn percent_decode_works() {
        assert_eq!(super::percent_decode("photo%20%C3%A9t%C3%A9.png"), "photo été.png");
        assert_eq!(super::percent_decode("abc%"), "abc%");
        assert_eq!(super::percent_decode("a%2"), "a%2");
    }
}
