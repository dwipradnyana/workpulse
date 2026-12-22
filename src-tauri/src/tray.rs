use crate::commands::settings::{RuntimeState, ShutdownPrompt};
use crate::db::{current_workday_for_conn, DbState};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    image::Image,
    menu::{MenuBuilder, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_notification::NotificationExt;

pub static ALLOW_EXIT: AtomicBool = AtomicBool::new(false);

/// Shows the main Workday Cockpit window, recreating its WebView if it was destroyed on tray minimize.
pub fn show_main(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    } else if let Err(err) =
        WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
            .title("WorkPulse")
            .inner_size(1200.0, 760.0)
            .min_inner_size(880.0, 580.0)
            .decorations(false)
            .center()
            .build()
    {
        eprintln!("Failed recreating main window: {err}");
    }
}

pub fn toggle_quick_capture_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("quick-capture") {
        match win.is_visible() {
            Ok(true) => {
                let _ = win.hide();
            }
            _ => {
                let _ = win.center();
                let _ = win.show();
                let _ = win.set_focus();
            }
        }
    }
}

pub fn send_notification(app: &AppHandle, title: &str, body: &str) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| format!("Failed to show notification: {e}"))
}

pub fn set_tray_tooltip(app: &AppHandle, tooltip: &str) {
    if let Some(tray) = app.tray_by_id("workpulse-tray") {
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

/// Builds the Windows system tray icon and quick-action context menu.
pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let open_item =
        MenuItem::with_id(app, "open_cockpit", "Open Workday Cockpit", true, None::<&str>)?;
    let quick_log_item =
        MenuItem::with_id(app, "quick_log", "Quick Log", true, None::<&str>)?;
    let shutdown_item = MenuItem::with_id(
        app,
        "shutdown_ritual",
        "Start Shutdown Ritual",
        true,
        None::<&str>,
    )?;
    let test_notify_item = MenuItem::with_id(
        app,
        "test_notify",
        "Send Test Notification",
        true,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit WorkPulse", true, None::<&str>)?;

    let menu = MenuBuilder::new(app)
        .item(&open_item)
        .item(&quick_log_item)
        .item(&shutdown_item)
        .separator()
        .item(&test_notify_item)
        .separator()
        .item(&quit_item)
        .build()?;

    let icon = Image::from_bytes(include_bytes!("../icons/32x32.png"))?;

    TrayIconBuilder::with_id("workpulse-tray")
        .icon(icon)
        .menu(&menu)
        .tooltip("WorkPulse — Workday Cockpit")
        .show_menu_on_left_click(false)
        .on_menu_event(|app_handle, event| match event.id.as_ref() {
            "open_cockpit" => show_main(app_handle),
            "quick_log" => toggle_quick_capture_window(app_handle),
            "shutdown_ritual" => {
                let workday = {
                    let db = app_handle.state::<DbState>();
                    let result = db
                        .conn
                        .lock()
                        .ok()
                        .map(|c| current_workday_for_conn(&c))
                        .unwrap_or_default();
                    result
                };
                let prompt = ShutdownPrompt { date: workday, open_now: true };
                if let Ok(mut pending) = app_handle.state::<RuntimeState>().pending_shutdown.lock() {
                    *pending = Some(prompt.clone());
                }
                show_main(app_handle);
                let _ = app_handle.emit("shutdown:prompt", prompt);
            }
            "test_notify" => {
                let _ = send_notification(
                    app_handle,
                    "WorkPulse Ready",
                    "Windows toast notifications & system tray are active!",
                );
            }
            "quit" => {
                ALLOW_EXIT.store(true, Ordering::SeqCst);
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}
