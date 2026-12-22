use crate::commands::priorities::Priority;
use crate::db::{current_workday_for_conn, get_setting, DbState};
#[cfg(test)]
use crate::db::set_setting;
use crate::obsidian;
use crate::obsidian::writer::ObsidianSyncReport;
use rusqlite::{params, Connection, OptionalExtension};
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
    /// Set when the review was saved but the Obsidian mirror could not be written.
    pub obsidian_error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MorningNote {
    pub date: String,
    pub text: String,
}

/// What the last workdays left for this morning.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MorningCarryOverPayload {
    /// Every unfinished priority from before today, newest day first.
    pub unfinished_priorities: Vec<Priority>,
    /// The note the user left at the end of their last workday.
    pub note: Option<MorningNote>,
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

/// Saves the Shutdown Ritual. `done_ids` are priorities ticked as finished; the others stay
/// open and are offered again the next morning. The Obsidian mirror is best effort: a sync failure is
/// reported in `obsidian_error` and never undoes or hides the saved review.
pub(crate) fn record_shutdown(
    conn: &Connection,
    effective_date: &str,
    small_win: &str,
    reflection: &str,
    done_ids: &[i64],
) -> Result<CompleteShutdownResult, String> {
    for pid in done_ids {
        conn.execute(
            "UPDATE priorities
             SET status = 'done', updated_at = datetime('now')
             WHERE id = ?1 AND status = 'todo' AND deleted_at IS NULL",
            params![pid],
        )
        .map_err(|e| format!("Failed finishing priority #{pid}: {e}"))?;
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

    let sync_enabled = get_setting(conn, "obsidian_sync_enabled", "false") == "true";
    let vault_path = get_setting(conn, "obsidian_vault_path", "");
    let (obsidian_report, obsidian_error) = if sync_enabled && !vault_path.trim().is_empty() {
        match obsidian::sync_single_daily(conn, effective_date, false) {
            Ok(report) => (Some(report), None),
            Err(err) => (None, Some(err)),
        }
    } else {
        (None, None)
    };

    Ok(CompleteShutdownResult {
        review: ShutdownReviewInfo {
            review_date: effective_date.to_string(),
            small_win: trimmed_win,
            reflection: trimmed_refl,
        },
        obsidian_report,
        obsidian_error,
    })
}

#[tauri::command]
pub fn complete_shutdown(
    app: AppHandle,
    db: State<'_, DbState>,
    date: Option<String>,
    small_win: String,
    reflection: String,
    done_ids: Vec<i64>,
) -> Result<CompleteShutdownResult, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let effective_date = date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));

    let result = record_shutdown(&conn, &effective_date, &small_win, &reflection, &done_ids)?;

    drop(conn);
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "priorities" }));
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "shutdown" }));

    Ok(result)
}

/// Stored in `reflection` when a day is skipped.
const SKIPPED_NOTE: &str = "Skipped / Day Off";
/// Written by versions up to 0.1.0 when the morning banner was dismissed.
const LEGACY_DISMISSED_NOTE: &str = "Resolved via Morning Carry-Over";

/// Marks a workday as skipped. Its unfinished priorities stay open, so the next morning
/// offers them again, and a review that was already saved is kept.
pub(crate) fn record_skip(conn: &Connection, effective_date: &str, note: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO shutdown_reviews (review_date, small_win, reflection)
         VALUES (?1, '', ?2)
         ON CONFLICT(review_date) DO UPDATE SET
           reflection = CASE
               WHEN deleted_at IS NULL AND (small_win <> '' OR reflection <> '') THEN reflection
               ELSE excluded.reflection
           END,
           deleted_at = NULL,
           updated_at = datetime('now')",
        params![effective_date, note],
    )
    .map_err(|e| format!("Failed skipping shutdown review: {e}"))?;
    Ok(())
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
        .unwrap_or_else(|| SKIPPED_NOTE.to_string());

    record_skip(&conn, &effective_date, &note)?;

    drop(conn);
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "priorities" }));
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "shutdown" }));
    Ok(())
}

/// Unfinished priorities from earlier days, plus the note left on the last workday that
/// wasn't skipped. Nothing here depends on whether that day was formally ended, so a task
/// can never drop out of sight.
pub(crate) fn morning_carryover(conn: &Connection, today: &str) -> Result<Option<MorningCarryOverPayload>, String> {
    let unfinished_priorities = conn
        .prepare(
            "SELECT id, title, status, target_date, sort_order, created_at, updated_at
             FROM priorities
             WHERE target_date < ?1 AND status = 'todo' AND deleted_at IS NULL
             ORDER BY target_date DESC, sort_order ASC, id ASC",
        )
        .and_then(|mut stmt| {
            stmt.query_map(params![today], |row| {
                Ok(Priority {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    status: row.get(2)?,
                    target_date: row.get(3)?,
                    sort_order: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()
        })
        .map_err(|e| format!("Failed loading carry-over priorities: {e}"))?;

    let note = conn
        .query_row(
            "SELECT review_date, reflection
             FROM shutdown_reviews
             WHERE review_date < ?1 AND deleted_at IS NULL AND reflection NOT IN (?2, ?3)
             ORDER BY review_date DESC
             LIMIT 1",
            params![today, SKIPPED_NOTE, LEGACY_DISMISSED_NOTE],
            |row| Ok(MorningNote { date: row.get(0)?, text: row.get(1)? }),
        )
        .optional()
        .map_err(|e| format!("Failed loading the note for today: {e}"))?
        .filter(|n| !n.text.trim().is_empty());

    if unfinished_priorities.is_empty() && note.is_none() {
        return Ok(None);
    }
    Ok(Some(MorningCarryOverPayload { unfinished_priorities, note }))
}

#[tauri::command]
pub fn get_morning_carryover(db: State<'_, DbState>) -> Result<Option<MorningCarryOverPayload>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    let today = current_workday_for_conn(&conn);
    morning_carryover(&conn, &today)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    fn test_conn() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory db");
        conn.execute_batch(include_str!("../db/schema.sql")).expect("schema");
        conn
    }

    fn add_priority(conn: &Connection, title: &str, status: &str, date: &str) -> i64 {
        conn.execute(
            "INSERT INTO priorities (title, status, target_date, sort_order) VALUES (?1, ?2, ?3, 0)",
            params![title, status, date],
        )
        .expect("insert priority");
        conn.last_insert_rowid()
    }

    fn status_of(conn: &Connection, id: i64) -> String {
        conn.query_row("SELECT status FROM priorities WHERE id = ?1", params![id], |r| r.get(0))
            .expect("status")
    }

    fn offered(conn: &Connection, today: &str) -> Vec<String> {
        morning_carryover(conn, today)
            .unwrap()
            .map(|c| c.unfinished_priorities.into_iter().map(|p| p.title).collect())
            .unwrap_or_default()
    }

    fn note(conn: &Connection, today: &str) -> Option<String> {
        morning_carryover(conn, today).unwrap()?.note.map(|n| n.text)
    }

    #[test]
    fn ending_the_day_marks_what_was_finished_and_offers_the_rest_next_morning() {
        let conn = test_conn();
        let finished = add_priority(&conn, "Finished late", "todo", "2026-12-16");
        add_priority(&conn, "Still open", "todo", "2026-12-16");

        record_shutdown(&conn, "2026-12-16", "", "", &[finished]).unwrap();

        assert_eq!(status_of(&conn, finished), "done");
        assert_eq!(offered(&conn, "2026-12-17"), ["Still open"]);
        assert!(offered(&conn, "2026-12-16").is_empty(), "not offered on the same day");
    }

    #[test]
    fn a_skipped_day_offers_its_unfinished_priorities_later() {
        let conn = test_conn();
        add_priority(&conn, "Write report", "todo", "2026-12-16");
        add_priority(&conn, "Ship fix", "done", "2026-12-16");

        record_skip(&conn, "2026-12-16", SKIPPED_NOTE).unwrap();

        assert_eq!(offered(&conn, "2026-12-18"), ["Write report"]);
        assert_eq!(note(&conn, "2026-12-18"), None, "the skip marker is not a note from the user");
    }

    #[test]
    fn leftovers_from_several_days_are_offered_together_newest_first() {
        let conn = test_conn();
        add_priority(&conn, "Old", "todo", "2026-12-14");
        add_priority(&conn, "Newer", "todo", "2026-12-16");
        add_priority(&conn, "Parked on purpose", "parked", "2026-12-16");
        add_priority(&conn, "Today", "todo", "2026-12-17");

        assert_eq!(offered(&conn, "2026-12-17"), ["Newer", "Old"]);
    }

    #[test]
    fn the_note_for_tomorrow_comes_from_the_last_workday_only() {
        let conn = test_conn();
        record_shutdown(&conn, "2026-12-15", "", "older note", &[]).unwrap();
        record_shutdown(&conn, "2026-12-16", "", "Call Alex first", &[]).unwrap();

        assert_eq!(note(&conn, "2026-12-17").as_deref(), Some("Call Alex first"));
        assert_eq!(note(&conn, "2026-12-16").as_deref(), Some("older note"));

        record_shutdown(&conn, "2026-12-17", "a win", "", &[]).unwrap();
        assert_eq!(note(&conn, "2026-12-18"), None);
    }

    #[test]
    fn skipping_after_the_day_was_ended_keeps_the_saved_review() {
        let conn = test_conn();
        record_shutdown(&conn, "2026-12-16", "Won", "Call Alex first", &[]).unwrap();

        record_skip(&conn, "2026-12-16", SKIPPED_NOTE).unwrap();

        assert_eq!(note(&conn, "2026-12-17").as_deref(), Some("Call Alex first"));
    }

    #[test]
    fn completing_shutdown_saves_the_review_even_when_obsidian_sync_fails() {
        let conn = test_conn();
        set_setting(&conn, "obsidian_sync_enabled", "true").unwrap();
        set_setting(&conn, "obsidian_vault_path", "Z:/definitely/not/a/vault").unwrap();

        let result = record_shutdown(&conn, "2026-12-16", "Small win", "Note", &[])
            .expect("shutdown should succeed even if the Obsidian sync fails");

        assert!(result.obsidian_error.is_some());
        let saved: String = conn
            .query_row(
                "SELECT small_win FROM shutdown_reviews WHERE review_date = '2026-12-16'",
                [],
                |r| r.get(0),
            )
            .expect("review saved");
        assert_eq!(saved, "Small win");
    }
}
