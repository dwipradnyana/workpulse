use crate::db::{get_setting, DbState};
use crate::focus::{emit_focus_tick, format_mm_ss, FocusRuntime, FocusSnapshot};
use crate::tray::set_tray_tooltip;
use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use tauri::{AppHandle, State};

fn load_priority_title(db: &DbState, priority_id: Option<i64>) -> Option<String> {
    let pid = priority_id?;
    let conn = db.conn.lock().ok()?;
    conn.query_row(
        "SELECT title FROM priorities WHERE id = ?1 AND deleted_at IS NULL",
        params![pid],
        |row| row.get(0),
    )
    .optional()
    .ok()
    .flatten()
}

#[tauri::command]
pub fn get_focus_state(runtime: State<'_, FocusRuntime>) -> Result<FocusSnapshot, String> {
    runtime
        .active
        .lock()
        .map(|s| s.clone())
        .map_err(|_| "Focus state lock poisoned".to_string())
}

#[tauri::command]
pub fn start_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
    priority_id: Option<i64>,
    minutes: Option<i64>,
) -> Result<FocusSnapshot, String> {
    let planned_minutes = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        minutes.unwrap_or_else(|| {
            get_setting(&conn, "focus_minutes", "45")
                .parse::<i64>()
                .unwrap_or(45)
        })
    }
    .clamp(1, 180);

    // Interrupt any currently active session before starting a new one.
    let existing_session = {
        runtime
            .active
            .lock()
            .ok()
            .and_then(|s| s.session_id.map(|id| (id, s.accumulated_active_seconds)))
    };

    let priority_title = load_priority_title(&db, priority_id);
    let started_at = Utc::now().to_rfc3339();

    let session_id = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;

        if let Some((old_id, old_secs)) = existing_session {
            let _ = conn.execute(
                "UPDATE focus_sessions
                 SET status = 'interrupted',
                     accumulated_active_seconds = ?1,
                     ended_at = datetime('now'),
                     updated_at = datetime('now')
                 WHERE id = ?2 AND status IN ('running', 'paused')",
                params![old_secs, old_id],
            );
        }

        conn.execute(
            "INSERT INTO focus_sessions (priority_id, planned_minutes, accumulated_active_seconds, status, started_at)
             VALUES (?1, ?2, 0, 'running', ?3)",
            params![priority_id, planned_minutes, started_at],
        )
        .map_err(|e| format!("Failed creating focus session: {e}"))?;

        conn.last_insert_rowid()
    };

    if let Ok(mut guard) = runtime.last_tick_utc.lock() {
        *guard = Some(Utc::now());
    }

    let snapshot = {
        let mut snap = runtime
            .active
            .lock()
            .map_err(|_| "Focus state lock poisoned".to_string())?;
        *snap = FocusSnapshot {
            session_id: Some(session_id),
            priority_id,
            priority_title,
            planned_minutes,
            accumulated_active_seconds: 0,
            remaining_seconds: planned_minutes * 60,
            status: "running".to_string(),
            pause_reason: None,
            pending_recovery: None,
        };
        snap.clone()
    };

    set_tray_tooltip(
        &app,
        &format!("WorkPulse — Focus {}", format_mm_ss(snapshot.remaining_seconds)),
    );
    emit_focus_tick(&app, &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub fn pause_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
) -> Result<FocusSnapshot, String> {
    let snapshot = {
        let mut snap = runtime
            .active
            .lock()
            .map_err(|_| "Focus state lock poisoned".to_string())?;
        if snap.status == "running" {
            snap.status = "paused".to_string();
            snap.pause_reason = Some("manual".to_string());
        }
        snap.clone()
    };

    if let Some(session_id) = snapshot.session_id {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        conn.execute(
            "UPDATE focus_sessions
             SET status = 'paused',
                 accumulated_active_seconds = ?1,
                 paused_at = datetime('now'),
                 updated_at = datetime('now')
             WHERE id = ?2",
            params![snapshot.accumulated_active_seconds, session_id],
        )
        .map_err(|e| format!("Failed pausing focus session: {e}"))?;
    }

    set_tray_tooltip(
        &app,
        &format!("WorkPulse — Paused ({})", format_mm_ss(snapshot.remaining_seconds)),
    );
    emit_focus_tick(&app, &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub fn resume_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
) -> Result<FocusSnapshot, String> {
    if let Ok(mut guard) = runtime.last_tick_utc.lock() {
        *guard = Some(Utc::now());
    }

    let snapshot = {
        let mut snap = runtime
            .active
            .lock()
            .map_err(|_| "Focus state lock poisoned".to_string())?;
        if snap.session_id.is_some() && snap.status == "paused" {
            snap.status = "running".to_string();
            snap.pause_reason = None;
        }
        snap.clone()
    };

    if let Some(session_id) = snapshot.session_id {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        conn.execute(
            "UPDATE focus_sessions
             SET status = 'running', paused_at = NULL, updated_at = datetime('now')
             WHERE id = ?1",
            params![session_id],
        )
        .map_err(|e| format!("Failed resuming focus session: {e}"))?;
    }

    set_tray_tooltip(
        &app,
        &format!("WorkPulse — Focus {}", format_mm_ss(snapshot.remaining_seconds)),
    );
    emit_focus_tick(&app, &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub fn stop_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
    completed: bool,
) -> Result<FocusSnapshot, String> {
    let existing = {
        runtime
            .active
            .lock()
            .map_err(|_| "Focus state lock poisoned".to_string())?
            .clone()
    };

    let default_minutes = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;

        if let Some(session_id) = existing.session_id {
            let final_status = if completed { "completed" } else { "interrupted" };
            conn.execute(
                "UPDATE focus_sessions
                 SET status = ?1,
                     accumulated_active_seconds = ?2,
                     ended_at = datetime('now'),
                     updated_at = datetime('now')
                 WHERE id = ?3",
                params![final_status, existing.accumulated_active_seconds, session_id],
            )
            .map_err(|e| format!("Failed stopping focus session: {e}"))?;
        }

        get_setting(&conn, "focus_minutes", "45")
            .parse::<i64>()
            .unwrap_or(45)
    };

    let snapshot = {
        let mut snap = runtime
            .active
            .lock()
            .map_err(|_| "Focus state lock poisoned".to_string())?;
        *snap = FocusSnapshot {
            session_id: None,
            priority_id: None,
            priority_title: None,
            planned_minutes: default_minutes,
            accumulated_active_seconds: 0,
            remaining_seconds: default_minutes * 60,
            status: "idle".to_string(),
            pause_reason: None,
            pending_recovery: None,
        };
        snap.clone()
    };

    set_tray_tooltip(&app, "WorkPulse — Workday Cockpit");
    emit_focus_tick(&app, &snapshot);
    Ok(snapshot)
}

#[tauri::command]
pub fn recover_interrupted_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
    session_id: i64,
    action: String,
) -> Result<FocusSnapshot, String> {
    let recovery = {
        let snap = runtime
            .active
            .lock()
            .map_err(|_| "Focus state lock poisoned".to_string())?;
        snap.pending_recovery
            .clone()
            .filter(|r| r.session_id == session_id)
            .ok_or_else(|| "Sesi fokus untuk dipulihkan tidak ditemukan.".to_string())?
    };

    let default_minutes = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        get_setting(&conn, "focus_minutes", "45")
            .parse::<i64>()
            .unwrap_or(45)
    };

    match action.as_str() {
        "resume" => {
            {
                let conn = db
                    .conn
                    .lock()
                    .map_err(|_| "Database lock poisoned".to_string())?;
                conn.execute(
                    "UPDATE focus_sessions
                     SET status = 'running', paused_at = NULL, updated_at = datetime('now')
                     WHERE id = ?1",
                    params![session_id],
                )
                .map_err(|e| format!("Failed resuming recovered focus session: {e}"))?;
            }

            if let Ok(mut guard) = runtime.last_tick_utc.lock() {
                *guard = Some(Utc::now());
            }

            let remaining = (recovery.planned_minutes * 60 - recovery.accumulated_active_seconds).max(60);
            let snapshot = {
                let mut snap = runtime
                    .active
                    .lock()
                    .map_err(|_| "Focus state lock poisoned".to_string())?;
                *snap = FocusSnapshot {
                    session_id: Some(recovery.session_id),
                    priority_id: recovery.priority_id,
                    priority_title: recovery.priority_title,
                    planned_minutes: recovery.planned_minutes,
                    accumulated_active_seconds: recovery.accumulated_active_seconds,
                    remaining_seconds: remaining,
                    status: "running".to_string(),
                    pause_reason: None,
                    pending_recovery: None,
                };
                snap.clone()
            };

            set_tray_tooltip(
                &app,
                &format!("WorkPulse — Focus {}", format_mm_ss(snapshot.remaining_seconds)),
            );
            emit_focus_tick(&app, &snapshot);
            Ok(snapshot)
        }
        "complete" | "discard" => {
            let final_status = if action == "complete" {
                "completed"
            } else {
                "interrupted"
            };
            {
                let conn = db
                    .conn
                    .lock()
                    .map_err(|_| "Database lock poisoned".to_string())?;
                conn.execute(
                    "UPDATE focus_sessions
                     SET status = ?1, ended_at = datetime('now'), updated_at = datetime('now')
                     WHERE id = ?2",
                    params![final_status, session_id],
                )
                .map_err(|e| format!("Failed finalizing recovered focus session: {e}"))?;
            }

            let snapshot = {
                let mut snap = runtime
                    .active
                    .lock()
                    .map_err(|_| "Focus state lock poisoned".to_string())?;
                *snap = FocusSnapshot {
                    session_id: None,
                    priority_id: None,
                    priority_title: None,
                    planned_minutes: default_minutes,
                    accumulated_active_seconds: 0,
                    remaining_seconds: default_minutes * 60,
                    status: "idle".to_string(),
                    pause_reason: None,
                    pending_recovery: None,
                };
                snap.clone()
            };

            emit_focus_tick(&app, &snapshot);
            Ok(snapshot)
        }
        _ => Err("Aksi recovery tidak dikenal. Gunakan 'resume', 'complete', atau 'discard'.".to_string()),
    }
}
