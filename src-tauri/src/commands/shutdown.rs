use crate::commands::priorities::Priority;
use crate::db::{current_workday_for_conn, get_setting, DbState};
use crate::obsidian;
use crate::obsidian::writer::ObsidianSyncReport;
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShutdownReviewInfo {
    pub review_date: String,
    pub small_win: String,
    pub reflection: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShutdownSummary {
    pub workday_date: String,
    pub priorities_done: i64,
    pub priorities_total: i64,
    pub unfinished_priorities: Vec<Priority>,
    pub logs_count: i64,
    pub focus_minutes_total: i64,
    pub existing_review: Option<ShutdownReviewInfo>,
    pub obsidian_sync_enabled: bool,
    pub obsidian_target_rel_path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompleteShutdownResult {
    pub review: ShutdownReviewInfo,
    pub obsidian_report: Option<ObsidianSyncReport>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MorningCarryOverPayload {
    pub previous_date: String,
    pub unfinished_priorities: Vec<Priority>,
}

#[tauri::command]
pub fn get_shutdown_summary(
    db: State<'_, DbState>,
    date: Option<String>,
) -> Result<ShutdownSummary, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let effective_date = date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));

    let (priorities_done, priorities_total): (i64, i64) = conn
        .query_row(
            "SELECT
                COALESCE(SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END), 0),
                COUNT(*)
             FROM priorities
             WHERE target_date = ?1 AND status IN ('todo', 'done') AND deleted_at IS NULL",
            params![effective_date],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|e| format!("Failed counting shutdown priorities: {e}"))?;

    let mut stmt = conn
        .prepare(
            "SELECT id, title, status, target_date, sort_order, created_at, updated_at
             FROM priorities
             WHERE target_date = ?1 AND status = 'todo' AND deleted_at IS NULL
             ORDER BY sort_order ASC, id ASC",
        )
        .map_err(|e| format!("Failed preparing unfinished priorities query: {e}"))?;

    let unfinished_priorities = stmt
        .query_map(params![effective_date], |row| {
            Ok(Priority {
                id: row.get(0)?,
                title: row.get(1)?,
                status: row.get(2)?,
                target_date: row.get(3)?,
                sort_order: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(|e| format!("Failed reading unfinished priorities: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping unfinished priorities: {e}"))?;

    let logs_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM work_logs WHERE workday_date = ?1 AND deleted_at IS NULL",
            params![effective_date],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed counting work logs: {e}"))?;

    let focus_seconds: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(accumulated_active_seconds), 0)
             FROM focus_sessions
             WHERE substr(started_at, 1, 10) = ?1 AND deleted_at IS NULL",
            params![effective_date],
            |row| row.get(0),
        )
        .unwrap_or(0);

    let existing_review = conn
        .query_row(
            "SELECT review_date, small_win, reflection
             FROM shutdown_reviews
             WHERE review_date = ?1 AND deleted_at IS NULL",
            params![effective_date],
            |row| {
                Ok(ShutdownReviewInfo {
                    review_date: row.get(0)?,
                    small_win: row.get(1)?,
                    reflection: row.get(2)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed querying existing shutdown review: {e}"))?;

    let obsidian_sync_enabled = get_setting(&conn, "obsidian_sync_enabled", "false") == "true";
    let subfolder = get_setting(&conn, "obsidian_subfolder", "WorkPulse");

    Ok(ShutdownSummary {
        workday_date: effective_date.clone(),
        priorities_done,
        priorities_total,
        unfinished_priorities,
        logs_count,
        focus_minutes_total: focus_seconds / 60,
        existing_review,
        obsidian_sync_enabled,
        obsidian_target_rel_path: format!("{subfolder}/Daily/{effective_date}.md"),
    })
}

#[tauri::command]
pub fn complete_shutdown(
    app: AppHandle,
    db: State<'_, DbState>,
    date: Option<String>,
    small_win: String,
    reflection: String,
    park_ids: Vec<i64>,
) -> Result<CompleteShutdownResult, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let effective_date = date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));

    for pid in park_ids {
        conn.execute(
            "UPDATE priorities
             SET status = 'parked', updated_at = datetime('now')
             WHERE id = ?1 AND deleted_at IS NULL",
            params![pid],
        )
        .map_err(|e| format!("Failed parking priority #{pid}: {e}"))?;
    }

    let trimmed_win = small_win.trim().to_string();
    let trimmed_refl = reflection.trim().to_string();

    conn.execute(
        "INSERT INTO shutdown_reviews (review_date, small_win, reflection)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(review_date) DO UPDATE SET
           small_win = excluded.small_win,
           reflection = excluded.reflection,
           deleted_at = NULL,
           updated_at = datetime('now')",
        params![effective_date, trimmed_win, trimmed_refl],
    )
    .map_err(|e| format!("Failed saving shutdown review: {e}"))?;

    let sync_enabled = get_setting(&conn, "obsidian_sync_enabled", "false") == "true";
    let vault_path = get_setting(&conn, "obsidian_vault_path", "");

    let obsidian_report = if sync_enabled && !vault_path.trim().is_empty() {
        Some(obsidian::sync_single_daily(&conn, &effective_date, false)?)
    } else {
        None
    };

    drop(conn);
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "priorities" }));
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "shutdown" }));

    Ok(CompleteShutdownResult {
        review: ShutdownReviewInfo {
            review_date: effective_date,
            small_win: trimmed_win,
            reflection: trimmed_refl,
        },
        obsidian_report,
    })
}

#[tauri::command]
pub fn skip_shutdown(
    app: AppHandle,
    db: State<'_, DbState>,
    date: Option<String>,
    reason: Option<String>,
) -> Result<(), String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let effective_date = date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));

    let note = reason
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Skipped / Cuti / Libur".to_string());

    conn.execute(
        "INSERT INTO shutdown_reviews (review_date, small_win, reflection)
         VALUES (?1, '', ?2)
         ON CONFLICT(review_date) DO UPDATE SET
           reflection = excluded.reflection,
           deleted_at = NULL,
           updated_at = datetime('now')",
        params![effective_date, note],
    )
    .map_err(|e| format!("Failed skipping shutdown review: {e}"))?;

    drop(conn);
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "shutdown" }));
    Ok(())
}

/// Checks if a prior workday still has unclosed `todo` priorities and no shutdown review,
/// e.g. when the user turned off their laptop before the 17:30 Shutdown Ritual reminder.
#[tauri::command]
pub fn get_morning_carryover(db: State<'_, DbState>) -> Result<Option<MorningCarryOverPayload>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let today = current_workday_for_conn(&conn);
    let prev_date: Option<String> = conn
        .query_row(
            "SELECT p.target_date
             FROM priorities p
             LEFT JOIN shutdown_reviews s
               ON s.review_date = p.target_date AND s.deleted_at IS NULL
             WHERE p.target_date < ?1
               AND p.status = 'todo'
               AND p.deleted_at IS NULL
               AND s.id IS NULL
             ORDER BY p.target_date DESC
             LIMIT 1",
            params![today],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed checking morning carry-over: {e}"))?;

    let Some(previous_date) = prev_date else {
        return Ok(None);
    };

    let mut stmt = conn
        .prepare(
            "SELECT id, title, status, target_date, sort_order, created_at, updated_at
             FROM priorities
             WHERE target_date = ?1 AND status = 'todo' AND deleted_at IS NULL
             ORDER BY sort_order ASC, id ASC",
        )
        .map_err(|e| format!("Failed preparing carry-over priorities: {e}"))?;

    let unfinished_priorities = stmt
        .query_map(params![previous_date], |row| {
            Ok(Priority {
                id: row.get(0)?,
                title: row.get(1)?,
                status: row.get(2)?,
                target_date: row.get(3)?,
                sort_order: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(|e| format!("Failed loading carry-over priorities: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping carry-over priorities: {e}"))?;

    if unfinished_priorities.is_empty() {
        return Ok(None);
    }

    Ok(Some(MorningCarryOverPayload {
        previous_date,
        unfinished_priorities,
    }))
}
