//! Nouvelle version disponible ? Une simple lecture de la dernière release publiée sur GitHub :
//! ni identifiant, ni version installée, ni contenu ne sont envoyés.

use crate::error::{AppError, Result};
use std::time::Duration;

const LATEST: &str = "https://api.github.com/repos/Ben-Jii35/Carnet./releases/latest";

/// « v1.2.3 » ou « 1.2.3 ». Les pré-versions (« 1.2.3-test.1 ») sont ignorées.
fn parse(v: &str) -> Option<(u32, u32, u32)> {
    let mut it = v.trim().trim_start_matches('v').split('.').map(|p| p.parse().ok());
    let out = (it.next()??, it.next()??, it.next()??);
    it.next().is_none().then_some(out)
}

/// `latest` sans son « v », si c'est une version plus récente que `current`.
fn newer(latest: &str, current: &str) -> Option<String> {
    // Version de test installée : la version finale du même numéro est plus récente.
    let (base, pre) = current.split_once('-').map_or((current, false), |(b, _)| (b, true));
    let (l, c) = (parse(latest)?, parse(base)?);
    (l > c || (pre && l == c)).then(|| latest.trim().trim_start_matches('v').to_string())
}

/// Numéro de la nouvelle version, ou `None` si Carnet est à jour.
#[tauri::command]
pub async fn update_check(app: tauri::AppHandle) -> Result<Option<String>> {
    #[derive(serde::Deserialize)]
    struct Release {
        tag_name: String,
    }
    let fail = |e: reqwest::Error| AppError::Invalid(format!("Vérification impossible : {e}"));
    let release: Release = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("Carnet")
        .build()
        .map_err(fail)?
        .get(LATEST)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(fail)?
        .json()
        .await
        .map_err(fail)?;
    Ok(newer(&release.tag_name, &app.package_info().version.to_string()))
}

#[cfg(test)]
mod tests {
    use super::newer;

    #[test]
    fn compares_versions_as_numbers() {
        assert_eq!(newer("v1.3.0", "1.2.0").as_deref(), Some("1.3.0"));
        assert_eq!(newer("v1.10.0", "1.9.3").as_deref(), Some("1.10.0"));
        assert_eq!(newer("v1.2.0", "1.2.0"), None);
        assert_eq!(newer("v1.1.9", "1.2.0"), None);
    }

    #[test]
    fn test_versions() {
        assert_eq!(newer("v1.3.0", "1.3.0-test.1").as_deref(), Some("1.3.0"));
        assert_eq!(newer("v1.3.0-test.1", "1.2.0"), None);
        assert_eq!(newer("nightly", "1.2.0"), None);
    }
}
