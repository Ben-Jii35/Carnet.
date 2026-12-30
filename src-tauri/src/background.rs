//! Carnet en arrière-plan : fermer la fenêtre la cache, une icône près de l'horloge la rouvre
//! ou quitte vraiment. C'est l'interface qui choisit (réglage « En fermant la fenêtre »).

use crate::error::{AppError, Result};
use crate::state::AppState;
use serde::Deserialize;
use std::sync::Arc;
use std::time::Duration;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::ManagerExt;

const TRAY: &str = "carnet";
const OPEN: &str = "tray-open";
const QUIT: &str = "tray-quit";
/// Argument du lancement automatique : Carnet démarre sans montrer sa fenêtre.
pub const HIDDEN_ARG: &str = "--arriere-plan";
const TICK: Duration = Duration::from_secs(30);
/// Au-delà, on quitte même si l'interface n'a pas confirmé que tout est enregistré.
const QUIT_TIMEOUT: Duration = Duration::from_secs(4);

/// Textes du menu, traduits par l'interface.
#[derive(Debug, Deserialize)]
pub struct TrayLabels {
    pub open: String,
    pub quit: String,
}

/// Montre la fenêtre, qu'elle soit cachée, réduite ou derrière les autres.
pub fn show_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// L'interface enregistre ce qui est en attente puis appelle `app_quit`.
fn request_quit(app: &AppHandle) {
    let _ = app.emit("quit-requested", ());
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(QUIT_TIMEOUT);
        app.exit(0);
    });
}

/// Affiche l'icône (avec ces textes), ou la retire si `labels` est vide.
/// Une erreur n'empêche pas de rester en arrière-plan : relancer Carnet rouvre la fenêtre.
#[tauri::command]
pub fn tray_set(app: AppHandle, labels: Option<TrayLabels>) -> Result<()> {
    let Some(labels) = labels else {
        app.remove_tray_by_id(TRAY);
        return Ok(());
    };
    let fail = |e: tauri::Error| AppError::Invalid(format!("Icône près de l'horloge indisponible : {e}"));
    let open = MenuItemBuilder::with_id(OPEN, labels.open).build(&app).map_err(fail)?;
    let quit = MenuItemBuilder::with_id(QUIT, labels.quit).build(&app).map_err(fail)?;
    let menu = MenuBuilder::new(&app).item(&open).separator().item(&quit).build().map_err(fail)?;
    if let Some(tray) = app.tray_by_id(TRAY) {
        return tray.set_menu(Some(menu)).map_err(fail);
    }
    let mut tray = TrayIconBuilder::with_id(TRAY)
        .title("Carnet")
        .tooltip("Carnet")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, e| match e.id().as_ref() {
            OPEN => show_window(app),
            QUIT => request_quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            let left = matches!(e, TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. });
            if left && !cfg!(target_os = "macos") {
                show_window(tray.app_handle());
            }
        });
    // Sur macOS, un titre s'écrirait en toutes lettres dans la barre des menus.
    if cfg!(target_os = "macos") {
        tray = tray.title("");
    }
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(&app).map_err(fail)?;
    Ok(())
}

/// Cache la fenêtre au lieu de la fermer. La sauvegarde « à la fermeture » se fait à ce
/// moment-là : l'ordinateur peut s'éteindre plus tard sans que Carnet soit quitté.
#[tauri::command]
pub fn window_hide(app: AppHandle) -> Result<()> {
    if let Some(w) = app.get_webview_window("main") {
        w.hide().map_err(|e| AppError::Invalid(e.to_string()))?;
    }
    std::thread::spawn(move || {
        let state = app.state::<Arc<AppState>>();
        match crate::state::backup_on_close(&state) {
            Ok(true) => crate::state::emit_backup(&state, &app),
            Ok(false) => {}
            Err(e) => log::error!("Sauvegarde à la fermeture échouée : {e}"),
        }
    });
    Ok(())
}

/// Vrai si Carnet vient d'être lancé avec la session, sans fenêtre.
pub fn starts_hidden(args: &[String]) -> bool {
    args.iter().any(|a| a == HIDDEN_ARG)
}

/// Lancement avec la session. Le système fait foi : l'utilisateur peut aussi le couper depuis Windows.
#[tauri::command]
pub fn autostart_get(app: AppHandle) -> Result<bool> {
    app.autolaunch().is_enabled().map_err(|e| AppError::Invalid(e.to_string()))
}

#[tauri::command]
pub fn autostart_set(app: AppHandle, on: bool) -> Result<bool> {
    let auto = app.autolaunch();
    // Couper un lancement déjà absent est une erreur sous Windows.
    if on || auto.is_enabled().unwrap_or(true) {
        (if on { auto.enable() } else { auto.disable() })
            .map_err(|e| AppError::Invalid(format!("Lancement automatique refusé par le système : {e}")))?;
    }
    autostart_get(app)
}

pub const CAPTURE: &str = "capture";

/// Petite fenêtre de capture, au-dessus des autres applications, sur l'écran où se trouve la souris.
/// `look` : thème et couleur, relus à chaque ouverture. Asynchrone : sous Windows, créer une fenêtre
/// depuis une commande ordinaire bloque l'application.
#[tauri::command]
pub async fn capture_show(app: AppHandle, look: String) -> Result<()> {
    let fail = |e: tauri::Error| AppError::Invalid(format!("Fenêtre de capture indisponible : {e}"));
    let w = match app.get_webview_window(CAPTURE) {
        Some(w) => {
            let _ = app.emit_to(CAPTURE, "capture-show", &look);
            w
        }
        None => {
            let safe: String = look.chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '=' | '&')).collect();
            let dark = safe.contains("theme=dark");
            let back = if dark { tauri::window::Color(29, 30, 33, 255) } else { tauri::window::Color(251, 250, 247, 255) };
            WebviewWindowBuilder::new(&app, CAPTURE, WebviewUrl::App(format!("capture.html?{safe}").into()))
                .title("Carnet")
                .inner_size(580.0, 128.0)
                .resizable(false)
                .maximizable(false)
                .minimizable(false)
                .decorations(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .visible(false)
                .background_color(back)
                .build()
                .map_err(fail)?
        }
    };
    place(&app, &w);
    w.show().and_then(|()| w.set_focus()).map_err(fail)
}

/// Au centre, dans le quart supérieur de l'écran. Sans information sur l'écran, la fenêtre reste où elle est.
fn place(app: &AppHandle, w: &tauri::WebviewWindow) {
    let screen = app.cursor_position().ok().and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten()).or_else(|| app.primary_monitor().ok().flatten());
    let (Some(screen), Ok(size)) = (screen, w.outer_size()) else { return };
    let (at, area) = (screen.position(), screen.size());
    let x = at.x + (area.width as i32 - size.width as i32) / 2;
    let y = at.y + (area.height as i32) / 4;
    let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
}

/// La cache au lieu de la fermer : elle rouvre aussitôt, avec ce qui n'a pas été envoyé.
#[tauri::command]
pub fn capture_hide(app: AppHandle) {
    if let Some(w) = app.get_webview_window(CAPTURE) {
        let _ = w.hide();
    }
}

#[tauri::command]
pub fn app_quit(app: AppHandle) {
    app.exit(0);
}

/// Réveille l'interface toutes les 30 s (`background-tick`) : fenêtre cachée, le système
/// ralentit ou suspend ses minuteurs, et les rappels ne sonneraient plus à l'heure.
pub fn spawn_tick(app: AppHandle) {
    std::thread::Builder::new()
        .name("carnet-tick".into())
        .spawn(move || loop {
            std::thread::sleep(TICK);
            let _ = app.emit("background-tick", ());
        })
        .expect("thread de réveil");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_automatic_launch_hides_the_window() {
        assert!(!starts_hidden(&["carnet.exe".into()]));
        assert!(starts_hidden(&["carnet.exe".into(), HIDDEN_ARG.into()]));
    }
}
