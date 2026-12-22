use crate::ai;
use crate::db::{current_workday_for_conn, get_setting, set_setting, DbState};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyStatus {
    pub shortcut: String,
    pub registered: bool,
    pub error: Option<String>,
}

/// Asks the main window to end the workday: right away when the user chose it in the tray,
/// or as a banner when it is only the daily reminder.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ShutdownPrompt {
    pub date: String,
    pub open_now: bool,
}

pub struct RuntimeState {
    pub hotkey_status: Mutex<HotkeyStatus>,
    pub pending_shutdown: Mutex<Option<ShutdownPrompt>>,
    pub last_shutdown_notified_date: Mutex<Option<String>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub work_start: String,
    pub work_end: String,
    pub workday_cutoff_hour: String,
    pub shutdown_reminder_time: String,
    pub hotkey: String,
    pub focus_minutes: i64,
    pub idle_threshold_minutes: i64,
    pub water_reminder_enabled: bool,
    pub eye_rest_enabled: bool,
    pub ai_provider: String,
    pub ai_privacy_acknowledged: bool,
    pub groq_model: String,
    pub gemini_model: String,
    pub ollama_url: String,
    pub ollama_model: String,
    pub has_groq_key: bool,
    pub has_gemini_key: bool,
    pub obsidian_sync_enabled: bool,
    pub obsidian_vault_path: String,
    pub obsidian_subfolder: String,
    pub theme: String,
    pub workday_date: String,
    pub hotkey_status: HotkeyStatus,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub work_start: Option<String>,
    pub work_end: Option<String>,
    pub workday_cutoff_hour: Option<String>,
    pub shutdown_reminder_time: Option<String>,
    pub focus_minutes: Option<i64>,
    pub idle_threshold_minutes: Option<i64>,
    pub water_reminder_enabled: Option<bool>,
    pub eye_rest_enabled: Option<bool>,
    pub ai_provider: Option<String>,
    pub ai_privacy_acknowledged: Option<bool>,
    pub groq_model: Option<String>,
    pub gemini_model: Option<String>,
    pub ollama_url: Option<String>,
    pub ollama_model: Option<String>,
    pub obsidian_sync_enabled: Option<bool>,
    pub obsidian_vault_path: Option<String>,
    pub obsidian_subfolder: Option<String>,
    pub theme: Option<String>,
}

#[tauri::command]
pub fn get_settings(
    db: State<'_, DbState>,
    runtime: State<'_, RuntimeState>,
) -> Result<AppSettings, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let hotkey_status = runtime
        .hotkey_status
        .lock()
        .map_err(|_| "Runtime lock poisoned".to_string())?
        .clone();

    let has_groq_key = ai::load_secret("groq_api_key").ok().flatten().is_some();
    let has_gemini_key = ai::load_secret("gemini_api_key").ok().flatten().is_some();

    Ok(AppSettings {
        work_start: get_setting(&conn, "work_start", "09:00"),
        work_end: get_setting(&conn, "work_end", "17:30"),
        workday_cutoff_hour: get_setting(&conn, "workday_cutoff_hour", "04:00"),
        shutdown_reminder_time: get_setting(&conn, "shutdown_reminder_time", "17:30"),
        hotkey: get_setting(&conn, "hotkey", "Ctrl+Alt+Space"),
        focus_minutes: get_setting(&conn, "focus_minutes", "45")
            .parse::<i64>()
            .unwrap_or(45),
        idle_threshold_minutes: get_setting(&conn, "idle_threshold_minutes", "5")
            .parse::<i64>()
            .unwrap_or(5),
        water_reminder_enabled: get_setting(&conn, "water_reminder_enabled", "false") == "true",
        eye_rest_enabled: get_setting(&conn, "eye_rest_enabled", "false") == "true",
        ai_provider: get_setting(&conn, "ai_provider", "none"),
        ai_privacy_acknowledged: get_setting(&conn, "ai_privacy_acknowledged", "false") == "true",
        groq_model: get_setting(&conn, "groq_model", "llama-3.3-70b-versatile"),
        gemini_model: get_setting(&conn, "gemini_model", "gemini-2.5-flash"),
        ollama_url: get_setting(&conn, "ollama_url", "http://localhost:11434"),
        ollama_model: get_setting(&conn, "ollama_model", "qwen2.5:3b"),
        has_groq_key,
        has_gemini_key,
        obsidian_sync_enabled: get_setting(&conn, "obsidian_sync_enabled", "false") == "true",
        obsidian_vault_path: get_setting(&conn, "obsidian_vault_path", ""),
        obsidian_subfolder: get_setting(&conn, "obsidian_subfolder", "WorkPulse"),
        theme: get_setting(&conn, "theme", "dark"),
        workday_date: current_workday_for_conn(&conn),
        hotkey_status,
    })
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, RuntimeState>,
    patch: SettingsPatch,
) -> Result<AppSettings, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    if let Some(v) = patch.work_start {
        set_setting(&conn, "work_start", v.trim())?;
    }
    if let Some(v) = patch.work_end {
        set_setting(&conn, "work_end", v.trim())?;
    }
    if let Some(v) = patch.workday_cutoff_hour {
        let trimmed = v.trim();
        chrono::NaiveTime::parse_from_str(trimmed, "%H:%M")
            .map_err(|_| "Workday cutoff must use HH:MM format (e.g. 04:00).".to_string())?;
        set_setting(&conn, "workday_cutoff_hour", trimmed)?;
    }
    if let Some(v) = patch.shutdown_reminder_time {
        set_setting(&conn, "shutdown_reminder_time", v.trim())?;
    }
    if let Some(mins) = patch.focus_minutes {
        set_setting(&conn, "focus_minutes", &mins.clamp(5, 180).to_string())?;
    }
    if let Some(mins) = patch.idle_threshold_minutes {
        set_setting(&conn, "idle_threshold_minutes", &mins.clamp(0, 60).to_string())?;
    }
    if let Some(enabled) = patch.water_reminder_enabled {
        set_setting(
            &conn,
            "water_reminder_enabled",
            if enabled { "true" } else { "false" },
        )?;
    }
    if let Some(enabled) = patch.eye_rest_enabled {
        set_setting(
            &conn,
            "eye_rest_enabled",
            if enabled { "true" } else { "false" },
        )?;
    }
    if let Some(provider) = patch.ai_provider {
        let normalized = match provider.as_str() {
            "groq" | "gemini" | "ollama" => provider,
            _ => "none".to_string(),
        };
        set_setting(&conn, "ai_provider", &normalized)?;
    }
    if let Some(ack) = patch.ai_privacy_acknowledged {
        set_setting(
            &conn,
            "ai_privacy_acknowledged",
            if ack { "true" } else { "false" },
        )?;
    }
    if let Some(model) = patch.groq_model {
        let trimmed = model.trim();
        if !trimmed.is_empty() {
            set_setting(&conn, "groq_model", trimmed)?;
        }
    }
    if let Some(model) = patch.gemini_model {
        let trimmed = model.trim();
        if !trimmed.is_empty() {
            set_setting(&conn, "gemini_model", trimmed)?;
        }
    }
    if let Some(url) = patch.ollama_url {
        let trimmed = url.trim();
        if !trimmed.is_empty() {
            set_setting(&conn, "ollama_url", trimmed)?;
        }
    }
    if let Some(model) = patch.ollama_model {
        let trimmed = model.trim();
        if !trimmed.is_empty() {
            set_setting(&conn, "ollama_model", trimmed)?;
        }
    }
    if let Some(enabled) = patch.obsidian_sync_enabled {
        set_setting(
            &conn,
            "obsidian_sync_enabled",
            if enabled { "true" } else { "false" },
        )?;
    }
    if let Some(vault_path) = patch.obsidian_vault_path {
        set_setting(&conn, "obsidian_vault_path", vault_path.trim())?;
    }
    if let Some(sub) = patch.obsidian_subfolder {
        let trimmed = sub.trim();
        set_setting(
            &conn,
            "obsidian_subfolder",
            if trimmed.is_empty() { "WorkPulse" } else { trimmed },
        )?;
    }
    if let Some(theme) = patch.theme {
        let normalized = match theme.as_str() {
            "light" | "system" | "dark" => theme,
            _ => "dark".to_string(),
        };
        set_setting(&conn, "theme", &normalized)?;
    }

    drop(conn);
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "settings" }));
    get_settings(db, runtime)
}

#[tauri::command]
pub fn save_ai_api_key(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, RuntimeState>,
    provider: Option<String>,
    api_key: String,
) -> Result<AppSettings, String> {
    let account = ai::key_account_for(provider.as_deref().unwrap_or("groq"));
    ai::save_secret(account, &api_key)?;
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "settings" }));
    get_settings(db, runtime)
}

#[tauri::command]
pub fn delete_ai_api_key(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, RuntimeState>,
    provider: Option<String>,
) -> Result<AppSettings, String> {
    let account = ai::key_account_for(provider.as_deref().unwrap_or("groq"));
    ai::delete_secret(account)?;
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "settings" }));
    get_settings(db, runtime)
}

pub fn shortcut_not_working(shortcut: &str) -> String {
    format!("The shortcut {shortcut} isn't working. Another app may be using it, so choose a different one.")
}

/// A shortcut that can't be used leaves the previous one in place.
fn status_after_failed_change(prev: String, prev_works: bool) -> HotkeyStatus {
    HotkeyStatus {
        registered: prev_works,
        error: (!prev_works).then(|| shortcut_not_working(&prev)),
        shortcut: prev,
    }
}

#[tauri::command]
pub fn update_hotkey(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, RuntimeState>,
    shortcut: String,
) -> Result<HotkeyStatus, String> {
    let trimmed = shortcut.trim().to_string();
    let parsed: Shortcut = trimmed
        .parse()
        .map_err(|_| format!("Invalid shortcut '{trimmed}'. Example: Ctrl+Alt+Space"))?;

    let manager = app.global_shortcut();
    let _ = manager.unregister_all();

    if let Err(err) = manager.register(parsed) {
        let prev = {
            let conn = db
                .conn
                .lock()
                .map_err(|_| "Database lock poisoned".to_string())?;
            get_setting(&conn, "hotkey", "Ctrl+Alt+Space")
        };
        let prev_works = prev
            .parse::<Shortcut>()
            .is_ok_and(|parsed| manager.register(parsed).is_ok());
        if let Ok(mut guard) = runtime.hotkey_status.lock() {
            *guard = status_after_failed_change(prev, prev_works);
        }
        eprintln!("Warning: shortcut '{trimmed}' failed to register: {err}");
        return Err(shortcut_not_working(&trimmed));
    }

    {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        set_setting(&conn, "hotkey", &trimmed)?;
    }

    let status = HotkeyStatus {
        shortcut: trimmed,
        registered: true,
        error: None,
    };
    if let Ok(mut guard) = runtime.hotkey_status.lock() {
        *guard = status.clone();
    }

    let _ = app.emit("data:changed", serde_json::json!({ "scope": "settings" }));
    Ok(status)
}

#[tauri::command]
pub fn consume_shutdown_prompt(runtime: State<'_, RuntimeState>) -> Option<ShutdownPrompt> {
    runtime
        .pending_shutdown
        .lock()
        .ok()
        .and_then(|mut guard| guard.take())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_rejected_shortcut_leaves_the_previous_one_working() {
        let status = status_after_failed_change("Ctrl+Shift+L".into(), true);
        assert!(status.registered);
        assert_eq!((status.shortcut.as_str(), status.error), ("Ctrl+Shift+L", None));

        let status = status_after_failed_change("Ctrl+Shift+L".into(), false);
        assert!(!status.registered);
        assert!(status.error.unwrap().contains("Ctrl+Shift+L"));
    }
}
