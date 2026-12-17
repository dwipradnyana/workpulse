pub mod idle_win;

use crate::commands::settings::RuntimeState;
use crate::db::{current_workday_for_conn, get_setting, DbState};
use crate::tray::{send_notification, set_tray_tooltip, show_main};
use chrono::{DateTime, Datelike, Local, NaiveTime, Utc, Weekday};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FocusRecoveryInfo {
    pub session_id: i64,
    pub priority_id: Option<i64>,
    pub priority_title: Option<String>,
    pub planned_minutes: i64,
    pub accumulated_active_seconds: i64,
    pub started_at: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FocusSnapshot {
    pub session_id: Option<i64>,
    pub priority_id: Option<i64>,
    pub priority_title: Option<String>,
    pub planned_minutes: i64,
    pub accumulated_active_seconds: i64,
    pub remaining_seconds: i64,
    pub status: String,
    pub pause_reason: Option<String>,
    pub pending_recovery: Option<FocusRecoveryInfo>,
}

pub struct FocusRuntime {
    pub active: Mutex<FocusSnapshot>,
    pub last_tick_utc: Mutex<Option<DateTime<Utc>>>,
}

impl FocusRuntime {
    pub fn idle_with_recovery(
        default_minutes: i64,
        recovery: Option<FocusRecoveryInfo>,
    ) -> Self {
        Self {
            active: Mutex::new(FocusSnapshot {
                session_id: None,
                priority_id: None,
                priority_title: None,
                planned_minutes: default_minutes,
                accumulated_active_seconds: 0,
                remaining_seconds: default_minutes * 60,
                status: "idle".to_string(),
                pause_reason: None,
                pending_recovery: recovery,
            }),
            last_tick_utc: Mutex::new(None),
        }
    }
}

pub fn format_mm_ss(total_seconds: i64) -> String {
    let clamped = total_seconds.max(0);
    let mins = clamped / 60;
    let secs = clamped % 60;
    format!("{mins:02}:{secs:02}")
}

/// Checks SQLite on startup for any unfinished focus session from an earlier run/restart.
pub fn load_pending_recovery(db: &DbState) -> Option<FocusRecoveryInfo> {
    let conn = db.conn.lock().ok()?;
    let row = conn
        .query_row(
            "SELECT f.id, f.priority_id, p.title, f.planned_minutes, f.accumulated_active_seconds, f.started_at
             FROM focus_sessions f
             LEFT JOIN priorities p ON p.id = f.priority_id AND p.deleted_at IS NULL
             WHERE f.status IN ('running', 'paused') AND f.deleted_at IS NULL
             ORDER BY f.id DESC
             LIMIT 1",
            [],
            |r| {
                Ok(FocusRecoveryInfo {
                    session_id: r.get(0)?,
                    priority_id: r.get(1)?,
                    priority_title: r.get(2)?,
                    planned_minutes: r.get(3)?,
                    accumulated_active_seconds: r.get(4)?,
                    started_at: r.get(5)?,
                })
            },
        )
        .optional()
        .ok()
        .flatten()?;

    Some(row)
}

pub fn emit_focus_tick(app: &AppHandle, snapshot: &FocusSnapshot) {
    let _ = app.emit("focus:tick", snapshot);
}

/// Spawns the 1-second background ticker that advances active sessions, persists progress,
/// and pauses cleanly if Windows sleeps or becomes idle.
pub fn spawn_focus_ticker(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(1));
        let mut tick_counter: u64 = 0;

        loop {
            interval.tick().await;
            tick_counter += 1;

            let runtime = app.state::<FocusRuntime>();
            let app_runtime = app.state::<RuntimeState>();
            let db = app.state::<DbState>();

            // Check weekday shutdown reminder every 30 seconds.
            if tick_counter % 30 == 1 {
                check_shutdown_reminder(&app, &db, &app_runtime);
            }

            let is_running = {
                runtime
                    .active
                    .lock()
                    .map(|s| s.status == "running")
                    .unwrap_or(false)
            };

            if !is_running {
                if let Ok(mut guard) = runtime.last_tick_utc.lock() {
                    *guard = None;
                }
                continue;
            }

            let now = Utc::now();
            let jumped_seconds = {
                let mut guard = match runtime.last_tick_utc.lock() {
                    Ok(g) => g,
                    Err(_) => continue,
                };
                let delta = guard
                    .map(|prev| now.signed_duration_since(prev).num_seconds())
                    .unwrap_or(1);
                *guard = Some(now);
                delta
            };

            // Detect OS sleep / hibernation gap (> 15s between 1s ticks).
            if jumped_seconds > 15 {
                pause_from_background(&app, &runtime, &db, "sleep", "Focus Session Paused (Sleep)", "Your PC went to sleep or hibernated. Focus timer was paused automatically.");
                continue;
            }

            // Detect OS idle timeout on Windows.
            let idle_threshold_secs = {
                db.conn
                    .lock()
                    .ok()
                    .map(|c| {
                        get_setting(&c, "idle_threshold_minutes", "5")
                            .parse::<u64>()
                            .unwrap_or(5)
                            * 60
                    })
                    .unwrap_or(300)
            };

            if idle_threshold_secs > 0 && idle_win::get_idle_seconds() >= idle_threshold_secs {
                pause_from_background(&app, &runtime, &db, "idle", "Focus Session Paused (Idle)", "No keyboard or mouse activity detected. Focus timer was paused automatically.");
                continue;
            }

            let mut completed_session: Option<(i64, i64, Option<String>)> = None;
            let snapshot_after = {
                let mut snap = match runtime.active.lock() {
                    Ok(s) => s,
                    Err(_) => continue,
                };
                if snap.status != "running" {
                    continue;
                }
                snap.accumulated_active_seconds += 1;
                let total = snap.planned_minutes * 60;
                snap.remaining_seconds = (total - snap.accumulated_active_seconds).max(0);

                if snap.accumulated_active_seconds >= total {
                    completed_session =
                        snap.session_id.map(|id| (id, snap.planned_minutes, snap.priority_title.clone()));
                }
                snap.clone()
            };

            if let Some((session_id, planned_minutes, priority_title)) = completed_session {
                if let Ok(conn) = db.conn.lock() {
                    let _ = conn.execute(
                        "UPDATE focus_sessions
                         SET status = 'completed',
                             accumulated_active_seconds = ?1,
                             ended_at = datetime('now'),
                             updated_at = datetime('now')
                         WHERE id = ?2",
                        params![planned_minutes * 60, session_id],
                    );
                }

                let default_mins = db
                    .conn
                    .lock()
                    .ok()
                    .and_then(|c| get_setting(&c, "focus_minutes", "45").parse::<i64>().ok())
                    .unwrap_or(45);

                if let Ok(mut snap) = runtime.active.lock() {
                    *snap = FocusSnapshot {
                        session_id: None,
                        priority_id: None,
                        priority_title: None,
                        planned_minutes: default_mins,
                        accumulated_active_seconds: 0,
                        remaining_seconds: default_mins * 60,
                        status: "idle".to_string(),
                        pause_reason: None,
                        pending_recovery: snap.pending_recovery.clone(),
                    };
                    emit_focus_tick(&app, &snap);
                }

                set_tray_tooltip(&app, "WorkPulse — Workday Cockpit");
                let body = match priority_title {
                    Some(title) => format!("{planned_minutes}-minute focus session for '{title}' completed!"),
                    None => format!("{planned_minutes}-minute focus session completed!"),
                };
                let _ = send_notification(&app, "Focus Session Complete", &body);
                let _ = app.emit(
                    "focus:completed",
                    serde_json::json!({ "sessionId": session_id, "plannedMinutes": planned_minutes }),
                );
                continue;
            }

            // Persist progress periodically so crashes lose at most a few seconds.
            if tick_counter % 10 == 0 {
                if let Some(session_id) = snapshot_after.session_id {
                    if let Ok(conn) = db.conn.lock() {
                        let _ = conn.execute(
                            "UPDATE focus_sessions
                             SET accumulated_active_seconds = ?1, updated_at = datetime('now')
                             WHERE id = ?2",
                            params![snapshot_after.accumulated_active_seconds, session_id],
                        );
                    }
                }
            }

            // Optional Phase 3 micro-habit nudges (disabled by default in Settings).
            let active_secs = snapshot_after.accumulated_active_seconds;
            if active_secs > 0 && active_secs % 1200 == 0 {
                let eye_rest_on = db
                    .conn
                    .lock()
                    .ok()
                    .map(|c| get_setting(&c, "eye_rest_enabled", "false") == "true")
                    .unwrap_or(false);
                if eye_rest_on {
                    let _ = send_notification(
                        &app,
                        "20-20-20 Eye Rest",
                        "20 minutes of focus — look at something 20 feet away for 20 seconds.",
                    );
                    let _ = app.emit("wellness:nudge", serde_json::json!({ "kind": "eye_rest" }));
                }
            }
            if active_secs > 0 && active_secs % 3600 == 0 {
                let water_on = db
                    .conn
                    .lock()
                    .ok()
                    .map(|c| get_setting(&c, "water_reminder_enabled", "false") == "true")
                    .unwrap_or(false);
                if water_on {
                    let _ = send_notification(
                        &app,
                        "Hydration Break",
                        "1 hour of focus — grab a glass of water to stay refreshed.",
                    );
                    let _ = app.emit("wellness:nudge", serde_json::json!({ "kind": "water" }));
                }
            }

            if tick_counter % 5 == 0 {
                set_tray_tooltip(
                    &app,
                    &format!("WorkPulse — Focus {}", format_mm_ss(snapshot_after.remaining_seconds)),
                );
            }

            emit_focus_tick(&app, &snapshot_after);
        }
    });
}

fn pause_from_background(
    app: &AppHandle,
    runtime: &FocusRuntime,
    db: &DbState,
    reason: &str,
    notif_title: &str,
    notif_body: &str,
) {
    let updated_snap = {
        let mut snap = match runtime.active.lock() {
            Ok(s) => s,
            Err(_) => return,
        };
        if snap.status != "running" {
            return;
        }
        snap.status = "paused".to_string();
        snap.pause_reason = Some(reason.to_string());
        snap.clone()
    };

    if let Some(session_id) = updated_snap.session_id {
        if let Ok(conn) = db.conn.lock() {
            let _ = conn.execute(
                "UPDATE focus_sessions
                 SET status = 'paused',
                     accumulated_active_seconds = ?1,
                     paused_at = datetime('now'),
                     updated_at = datetime('now')
                 WHERE id = ?2",
                params![updated_snap.accumulated_active_seconds, session_id],
            );
        }
    }

    set_tray_tooltip(
        app,
        &format!(
            "WorkPulse — Paused ({})",
            format_mm_ss(updated_snap.remaining_seconds)
        ),
    );
    emit_focus_tick(app, &updated_snap);
    let _ = app.emit(
        "focus:interrupted",
        serde_json::json!({ "reason": reason, "sessionId": updated_snap.session_id }),
    );
    let _ = send_notification(app, notif_title, notif_body);
}

fn check_shutdown_reminder(app: &AppHandle, db: &DbState, runtime: &RuntimeState) {
    let now_local = Local::now();
    if matches!(now_local.weekday(), Weekday::Sat | Weekday::Sun) {
        return;
    }

    let (workday_date, reminder_str, already_reviewed) = {
        let conn = match db.conn.lock() {
            Ok(c) => c,
            Err(_) => return,
        };
        let wd = current_workday_for_conn(&conn);
        let reminder = get_setting(&conn, "shutdown_reminder_time", "17:30");
        let reviewed: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM shutdown_reviews WHERE review_date = ?1 AND deleted_at IS NULL)",
                params![wd],
                |row| row.get(0),
            )
            .unwrap_or(false);
        (wd, reminder, reviewed)
    };

    if already_reviewed {
        return;
    }

    let target_time = match NaiveTime::parse_from_str(reminder_str.trim(), "%H:%M") {
        Ok(t) => t,
        Err(_) => return,
    };

    if now_local.time() < target_time {
        return;
    }

    {
        let mut last_guard = match runtime.last_shutdown_notified_date.lock() {
            Ok(g) => g,
            Err(_) => return,
        };
        if last_guard.as_deref() == Some(workday_date.as_str()) {
            return;
        }
        *last_guard = Some(workday_date.clone());
    }

    if let Ok(mut pending) = runtime.pending_shutdown_date.lock() {
        *pending = Some(workday_date.clone());
    }

    let _ = send_notification(
        app,
        "Time for Shutdown Ritual",
        "Review today's progress, park remaining tasks, and wrap up your workday.",
    );
    show_main(app);
    let _ = app.emit("shutdown:prompt", serde_json::json!({ "date": workday_date }));
}
