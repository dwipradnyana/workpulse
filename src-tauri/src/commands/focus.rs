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

/// Starts a session in SQLite and memory, interrupting any session already active.
fn begin_session(
    db: &DbState,
    runtime: &FocusRuntime,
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

    Ok(snapshot)
}

#[tauri::command]
pub fn start_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
    priority_id: Option<i64>,
    minutes: Option<i64>,
) -> Result<FocusSnapshot, String> {
    let snapshot = begin_session(&db, &runtime, priority_id, minutes)?;
    set_tray_tooltip(
        &app,
        &format!("WorkPulse — Focus {}", format_mm_ss(snapshot.remaining_seconds)),
    );
    emit_focus_tick(&app, &snapshot);
    Ok(snapshot)
}

/// Pauses the active session and saves its progress.
fn pause_session(
    db: &DbState,
    runtime: &FocusRuntime,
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

    Ok(snapshot)
}

#[tauri::command]
pub fn pause_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
) -> Result<FocusSnapshot, String> {
    let snapshot = pause_session(&db, &runtime)?;
    set_tray_tooltip(
        &app,
        &format!("WorkPulse — Paused ({})", format_mm_ss(snapshot.remaining_seconds)),
    );
    emit_focus_tick(&app, &snapshot);
    Ok(snapshot)
}

/// Resumes a paused session from its saved progress.
fn resume_session(
    db: &DbState,
    runtime: &FocusRuntime,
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

    Ok(snapshot)
}

#[tauri::command]
pub fn resume_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
) -> Result<FocusSnapshot, String> {
    let snapshot = resume_session(&db, &runtime)?;
    set_tray_tooltip(
        &app,
        &format!("WorkPulse — Focus {}", format_mm_ss(snapshot.remaining_seconds)),
    );
    emit_focus_tick(&app, &snapshot);
    Ok(snapshot)
}

/// Finalizes the active session and returns the timer to idle.
fn end_session(
    db: &DbState,
    runtime: &FocusRuntime,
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

    Ok(snapshot)
}

#[tauri::command]
pub fn stop_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
    completed: bool,
) -> Result<FocusSnapshot, String> {
    let snapshot = end_session(&db, &runtime, completed)?;
    set_tray_tooltip(&app, "WorkPulse — Workday Cockpit");
    emit_focus_tick(&app, &snapshot);
    Ok(snapshot)
}

/// Applies the user's choice for a session cut off by a restart: resume, complete or discard.
fn recover_session(
    db: &DbState,
    runtime: &FocusRuntime,
    session_id: i64,
    action: &str,
) -> Result<FocusSnapshot, String> {
    let recovery = {
        let snap = runtime
            .active
            .lock()
            .map_err(|_| "Focus state lock poisoned".to_string())?;
        snap.pending_recovery
            .clone()
            .filter(|r| r.session_id == session_id)
            .ok_or_else(|| "Focus session to recover was not found.".to_string())?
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

    match action {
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

            Ok(snapshot)
        }
        _ => Err("Unknown recovery action. Expected 'resume', 'complete', or 'discard'.".to_string()),
    }
}

#[tauri::command]
pub fn recover_interrupted_focus(
    app: AppHandle,
    db: State<'_, DbState>,
    runtime: State<'_, FocusRuntime>,
    session_id: i64,
    action: String,
) -> Result<FocusSnapshot, String> {
    let snapshot = recover_session(&db, &runtime, session_id, &action)?;

    if snapshot.status == "running" {
        set_tray_tooltip(
            &app,
            &format!("WorkPulse — Focus {}", format_mm_ss(snapshot.remaining_seconds)),
        );
    }
    emit_focus_tick(&app, &snapshot);
    Ok(snapshot)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::set_setting;
    use crate::focus::{load_pending_recovery, mark_paused};
    use crate::test_support::test_db;

    fn saved(db: &DbState, id: i64) -> (String, i64) {
        db.conn
            .lock()
            .unwrap()
            .query_row(
                "SELECT status, accumulated_active_seconds FROM focus_sessions WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .expect("focus session row")
    }

    /// Leaves a 25-minute session with `secs` of progress in the DB, then "restarts" the app.
    fn restarted_with(db: &DbState, secs: i64) -> (FocusRuntime, i64) {
        let before = FocusRuntime::idle_with_recovery(45, None);
        let id = begin_session(db, &before, None, Some(25)).unwrap().session_id.unwrap();
        before.active.lock().unwrap().accumulated_active_seconds = secs;
        mark_paused(&before, db, "sleep").expect("session was running");
        (FocusRuntime::idle_with_recovery(45, load_pending_recovery(db)), id)
    }

    #[test]
    fn pausing_and_resuming_keeps_the_focused_time() {
        let db = test_db();
        let rt = FocusRuntime::idle_with_recovery(45, None);
        let id = begin_session(&db, &rt, None, Some(25)).unwrap().session_id.unwrap();
        rt.active.lock().unwrap().accumulated_active_seconds = 300;

        assert_eq!(pause_session(&db, &rt).unwrap().status, "paused");
        assert_eq!(saved(&db, id), ("paused".to_string(), 300));

        let resumed = resume_session(&db, &rt).unwrap();
        assert_eq!(resumed.status, "running");
        assert_eq!(resumed.accumulated_active_seconds, 300);
        assert_eq!(saved(&db, id), ("running".to_string(), 300));
    }

    #[test]
    fn starting_a_new_session_keeps_the_progress_of_the_one_it_replaces() {
        let db = test_db();
        let rt = FocusRuntime::idle_with_recovery(45, None);
        let first = begin_session(&db, &rt, None, Some(25)).unwrap().session_id.unwrap();
        rt.active.lock().unwrap().accumulated_active_seconds = 120;

        let second = begin_session(&db, &rt, None, Some(10)).unwrap();

        assert_eq!(saved(&db, first), ("interrupted".to_string(), 120));
        assert_ne!(second.session_id, Some(first));
        assert_eq!(second.accumulated_active_seconds, 0);
        assert_eq!(second.remaining_seconds, 600);
    }

    #[test]
    fn session_length_uses_the_setting_and_stays_within_1_to_180_minutes() {
        let db = test_db();
        let rt = FocusRuntime::idle_with_recovery(45, None);
        set_setting(&db.conn.lock().unwrap(), "focus_minutes", "30").unwrap();

        assert_eq!(begin_session(&db, &rt, None, None).unwrap().planned_minutes, 30);
        assert_eq!(begin_session(&db, &rt, None, Some(0)).unwrap().planned_minutes, 1);
        assert_eq!(begin_session(&db, &rt, None, Some(999)).unwrap().planned_minutes, 180);
    }

    #[test]
    fn stopping_records_whether_the_session_was_finished() {
        for (completed, status) in [(true, "completed"), (false, "interrupted")] {
            let db = test_db();
            let rt = FocusRuntime::idle_with_recovery(45, None);
            let id = begin_session(&db, &rt, None, Some(25)).unwrap().session_id.unwrap();
            rt.active.lock().unwrap().accumulated_active_seconds = 90;

            let idle = end_session(&db, &rt, completed).unwrap();

            assert_eq!(idle.status, "idle");
            assert_eq!(saved(&db, id), (status.to_string(), 90));
            assert!(load_pending_recovery(&db).is_none());
        }
    }

    #[test]
    fn a_session_cut_off_by_a_restart_resumes_where_it_stopped() {
        let db = test_db();
        let (rt, id) = restarted_with(&db, 600);

        let snap = recover_session(&db, &rt, id, "resume").unwrap();

        assert_eq!(snap.status, "running");
        assert_eq!(snap.session_id, Some(id));
        assert_eq!(snap.accumulated_active_seconds, 600);
        assert_eq!(snap.remaining_seconds, 900);
        assert_eq!(saved(&db, id), ("running".to_string(), 600));
    }

    #[test]
    fn completing_or_discarding_a_recovered_session_closes_it() {
        for (action, status) in [("complete", "completed"), ("discard", "interrupted")] {
            let db = test_db();
            let (rt, id) = restarted_with(&db, 600);

            let snap = recover_session(&db, &rt, id, action).unwrap();

            assert_eq!(snap.status, "idle");
            assert!(snap.pending_recovery.is_none());
            assert_eq!(saved(&db, id), (status.to_string(), 600));
            assert!(load_pending_recovery(&db).is_none());
        }
    }

    #[test]
    fn a_failed_recovery_request_leaves_the_session_recoverable() {
        let db = test_db();
        let (rt, id) = restarted_with(&db, 600);

        assert!(recover_session(&db, &rt, id, "explode").is_err());
        assert!(recover_session(&db, &rt, id + 1, "discard").is_err());

        assert_eq!(saved(&db, id), ("paused".to_string(), 600));
        assert!(rt.active.lock().unwrap().pending_recovery.is_some());
    }
}
