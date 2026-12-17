use crate::db::DbState;
use crate::tray::{send_notification, show_main, toggle_quick_capture_window};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthStatus {
    pub app_version: String,
    pub db_connected: bool,
    pub db_path: String,
    pub settings_count: i64,
    pub logs_count: i64,
    pub priorities_count: i64,
}

#[tauri::command]
pub fn health_check(state: State<'_, DbState>) -> Result<HealthStatus, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let settings_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM app_settings", [], |row| row.get(0))
        .map_err(|e| format!("Failed querying app_settings: {e}"))?;

    let logs_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM work_logs", [], |row| row.get(0))
        .map_err(|e| format!("Failed querying work_logs: {e}"))?;

    let priorities_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM priorities", [], |row| row.get(0))
        .map_err(|e| format!("Failed querying priorities: {e}"))?;

    Ok(HealthStatus {
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        db_connected: true,
        db_path: state.db_path.to_string_lossy().to_string(),
        settings_count,
        logs_count,
        priorities_count,
    })
}

#[tauri::command]
pub fn send_test_notification(app: AppHandle) -> Result<(), String> {
    send_notification(
        &app,
        "WorkPulse Notification Test",
        "Windows desktop notifications are working properly.",
    )
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    show_main(&app);
}

#[tauri::command]
pub fn toggle_quick_capture(app: AppHandle) {
    toggle_quick_capture_window(&app);
}

#[tauri::command]
pub fn hide_quick_capture(app: AppHandle) {
    if let Some(win) = app.get_webview_window("quick-capture") {
        let _ = win.hide();
    }
}
