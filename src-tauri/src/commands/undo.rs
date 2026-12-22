use crate::commands::priorities::{active_priority_count, MAX_DAILY_PRIORITIES};
use crate::db::DbState;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UndoDeleteResult {
    /// The day already had 3 open priorities, so the restored one went to the Parking Lot.
    pub parked: bool,
}

/// Table and `data:changed` scope for each kind of item the UI can delete.
fn target(kind: &str) -> Result<(&'static str, &'static str), String> {
    match kind {
        "priority" => Ok(("priorities", "priorities")),
        "log" => Ok(("work_logs", "logs")),
        "meeting" => Ok(("meeting_notes", "meetings")),
        "standup" => Ok(("standup_brag_docs", "standup")),
        other => Err(format!("Unknown item type '{other}'.")),
    }
}

fn restore_deleted(conn: &Connection, kind: &str, id: i64) -> Result<UndoDeleteResult, String> {
    let (table, _) = target(kind)?;
    let mut parked = false;

    if kind == "priority" {
        let row: Option<(String, String)> = conn
            .query_row(
                "SELECT status, target_date FROM priorities WHERE id = ?1 AND deleted_at IS NOT NULL",
                params![id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|e| format!("Failed reading deleted priority: {e}"))?;
        if let Some((status, target_date)) = row {
            parked = status == "todo"
                && active_priority_count(conn, &target_date)? >= MAX_DAILY_PRIORITIES;
        }
    }

    // `table` comes from the fixed list in `target`, never from the caller.
    let set_status = if parked { "status = 'parked', " } else { "" };
    let restored = conn
        .execute(
            &format!(
                "UPDATE {table}
                 SET {set_status}deleted_at = NULL, updated_at = datetime('now')
                 WHERE id = ?1 AND deleted_at IS NOT NULL"
            ),
            params![id],
        )
        .map_err(|e| format!("Failed restoring deleted item: {e}"))?;
    if restored == 0 {
        return Err("This item is no longer available to restore.".to_string());
    }
    Ok(UndoDeleteResult { parked })
}

#[tauri::command]
pub fn undo_delete(
    app: AppHandle,
    state: State<'_, DbState>,
    kind: String,
    id: i64,
) -> Result<UndoDeleteResult, String> {
    let (_, scope) = target(&kind)?;
    let result = {
        let conn = state
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        restore_deleted(&conn, &kind, id)?
    };
    let _ = app.emit("data:changed", serde_json::json!({ "scope": scope }));
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::test_conn;

    fn add_priority(conn: &Connection, title: &str, status: &str) -> i64 {
        conn.execute(
            "INSERT INTO priorities (title, status, target_date) VALUES (?1, ?2, '2026-12-22')",
            params![title, status],
        )
        .unwrap();
        conn.last_insert_rowid()
    }

    fn delete(conn: &Connection, table: &str, id: i64) {
        conn.execute(
            &format!("UPDATE {table} SET deleted_at = datetime('now') WHERE id = ?1"),
            [id],
        )
        .unwrap();
    }

    fn status_if_visible(conn: &Connection, id: i64) -> Option<String> {
        conn.query_row(
            "SELECT status FROM priorities WHERE id = ?1 AND deleted_at IS NULL",
            [id],
            |r| r.get(0),
        )
        .optional()
        .unwrap()
    }

    #[test]
    fn every_deletable_kind_comes_back() {
        let conn = test_conn();
        conn.execute_batch(
            "INSERT INTO priorities (id, title, target_date) VALUES (7, 'p', '2026-12-22');
             INSERT INTO work_logs (id, content, workday_date) VALUES (7, 'l', '2026-12-22');
             INSERT INTO meeting_notes (id, title, meeting_date, raw_input) VALUES (7, 'm', '2026-12-22', 'raw');
             INSERT INTO standup_brag_docs (id, kind, title, period_start, period_end, content_md)
                VALUES (7, 'standup', 's', '2026-12-21', '2026-12-22', 'md');",
        )
        .unwrap();

        for kind in ["priority", "log", "meeting", "standup"] {
            let (table, _) = target(kind).unwrap();
            delete(&conn, table, 7);
            let result = restore_deleted(&conn, kind, 7).unwrap();
            assert!(!result.parked);
            let visible: i64 = conn
                .query_row(
                    &format!("SELECT COUNT(*) FROM {table} WHERE id = 7 AND deleted_at IS NULL"),
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(visible, 1, "{kind} was not restored");
        }
    }

    #[test]
    fn a_restored_priority_keeps_its_status_when_the_day_has_room() {
        let conn = test_conn();
        let done = add_priority(&conn, "done one", "done");
        add_priority(&conn, "a", "todo");
        add_priority(&conn, "b", "todo");
        delete(&conn, "priorities", done);

        assert!(!restore_deleted(&conn, "priority", done).unwrap().parked);
        assert_eq!(status_if_visible(&conn, done).as_deref(), Some("done"));
    }

    #[test]
    fn a_priority_restored_into_a_full_day_goes_to_the_parking_lot() {
        let conn = test_conn();
        let gone = add_priority(&conn, "gone", "todo");
        delete(&conn, "priorities", gone);
        for title in ["a", "b", "c"] {
            add_priority(&conn, title, "todo");
        }

        assert!(restore_deleted(&conn, "priority", gone).unwrap().parked);
        assert_eq!(status_if_visible(&conn, gone).as_deref(), Some("parked"));
    }

    #[test]
    fn a_finished_priority_returns_as_finished_even_when_three_are_open() {
        let conn = test_conn();
        let done = add_priority(&conn, "done one", "done");
        delete(&conn, "priorities", done);
        for title in ["a", "b", "c"] {
            add_priority(&conn, title, "todo");
        }

        assert!(!restore_deleted(&conn, "priority", done).unwrap().parked);
        assert_eq!(status_if_visible(&conn, done).as_deref(), Some("done"));
    }

    #[test]
    fn items_that_are_not_deleted_or_unknown_are_errors_and_stay_as_they_are() {
        let conn = test_conn();
        for title in ["a", "b", "c"] {
            add_priority(&conn, title, "todo");
        }

        assert!(restore_deleted(&conn, "priority", 1).is_err());
        assert_eq!(status_if_visible(&conn, 1).as_deref(), Some("todo"));
        assert!(restore_deleted(&conn, "log", 99).is_err());
        assert!(restore_deleted(&conn, "app_settings", 1).is_err());
    }
}
