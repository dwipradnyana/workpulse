use crate::db::DbState;
use rusqlite::{backup::Backup, Connection};
use std::path::Path;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

/// Exports a consistent snapshot of the live SQLite database (including WAL changes) using SQLite Online Backup API.
#[tauri::command]
pub fn export_db_backup(db: State<'_, DbState>, dest_path: String) -> Result<String, String> {
    let trimmed = dest_path.trim();
    if trimmed.is_empty() {
        return Err("Backup destination path cannot be empty.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    write_backup(&conn, trimmed)?;
    Ok(trimmed.to_string())
}

fn write_backup(conn: &Connection, dest_path: &str) -> Result<(), String> {
    let mut dst_conn = Connection::open(dest_path)
        .map_err(|e| format!("Failed to create backup file '{dest_path}': {e}"))?;

    let backup = Backup::new(conn, &mut dst_conn)
        .map_err(|e| format!("Failed to start SQLite backup: {e}"))?;

    backup
        .run_to_completion(64, Duration::from_millis(10), None)
        .map_err(|e| format!("Failed to finish SQLite backup: {e}"))
}

/// Validates and restores a WorkPulse SQLite backup into the active database safely on Windows.
#[tauri::command]
pub fn restore_db_backup(
    app: AppHandle,
    db: State<'_, DbState>,
    src_path: String,
) -> Result<(), String> {
    restore_from(&db, &src_path)?;
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "all" }));
    Ok(())
}

fn restore_from(db: &DbState, src_path: &str) -> Result<(), String> {
    let trimmed = src_path.trim();
    if trimmed.is_empty() || !Path::new(trimmed).exists() {
        return Err("Backup file not found.".to_string());
    }

    let src_conn = Connection::open(trimmed)
        .map_err(|e| format!("Failed to open backup file '{trimmed}': {e}"))?;

    // Verify the file looks like a valid WorkPulse database before overwriting.
    for required_table in ["priorities", "work_logs", "app_settings"] {
        let exists: bool = src_conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name=?1)",
                [required_table],
                |row| row.get(0),
            )
            .unwrap_or(false);
        if !exists {
            return Err(format!(
                "Invalid WorkPulse backup file (missing '{required_table}' table)."
            ));
        }
    }

    // Copy the backup into a private temporary database first: the user may be restoring
    // the pre-restore snapshot itself, which is overwritten below.
    let mut staged_conn =
        Connection::open("").map_err(|e| format!("Failed to prepare SQLite restore: {e}"))?;
    Backup::new(&src_conn, &mut staged_conn)
        .and_then(|b| b.run_to_completion(64, Duration::from_millis(10), None))
        .map_err(|e| format!("Failed to read backup file '{trimmed}': {e}"))?;
    drop(src_conn);

    let mut live_conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    // Create a safety pre-restore snapshot alongside the live DB first. The user was
    // promised this copy, so without it nothing is replaced.
    let pre_restore_path = db.db_path.with_extension("db.pre-restore.bak");
    Connection::open(&pre_restore_path)
        .and_then(|mut pre_conn| {
            Backup::new(&*live_conn, &mut pre_conn)?
                .run_to_completion(64, Duration::from_millis(5), None)
        })
        .map_err(|e| {
            format!("Nothing was replaced: a safety copy of your current data couldn't be saved ({e}).")
        })?;

    {
        // `restore` borrows `live_conn` mutably; keep it in its own scope so the
        // borrow ends before the lock guard is dropped.
        let restore = Backup::new(&staged_conn, &mut *live_conn)
            .map_err(|e| format!("Failed to start SQLite restore: {e}"))?;

        restore
            .run_to_completion(64, Duration::from_millis(10), None)
            .map_err(|e| format!("Failed to finish SQLite restore: {e}"))?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::{test_db_at, TempDir};

    fn add_log(db: &DbState, content: &str) {
        db.conn
            .lock()
            .unwrap()
            .execute(
                "INSERT INTO work_logs (content, tags, workday_date) VALUES (?1, '[]', '2026-12-16')",
                [content],
            )
            .expect("insert log");
    }

    fn logs(conn: &Connection) -> Vec<String> {
        conn.prepare("SELECT content FROM work_logs ORDER BY id")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap()
    }

    fn live_logs(db: &DbState) -> Vec<String> {
        logs(&db.conn.lock().unwrap())
    }

    fn export(db: &DbState, dest: &str) {
        write_backup(&db.conn.lock().unwrap(), dest).expect("export");
    }

    #[test]
    fn restoring_a_backup_brings_back_exactly_what_was_exported() {
        let dir = TempDir::new();
        let db = test_db_at(&dir.join("live.db"));
        add_log(&db, "before backup");
        export(&db, &dir.str("backup.db"));
        add_log(&db, "after backup");

        restore_from(&db, &dir.str("backup.db")).expect("restore");

        assert_eq!(live_logs(&db), ["before backup"]);
        // Search uses a separate FTS index, which has to come back too.
        let hits: i64 = db
            .conn
            .lock()
            .unwrap()
            .query_row("SELECT COUNT(*) FROM work_logs_fts WHERE work_logs_fts MATCH 'backup'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(hits, 1);
    }

    #[test]
    fn exporting_over_an_older_backup_replaces_its_contents() {
        let dir = TempDir::new();
        let db = test_db_at(&dir.join("live.db"));
        add_log(&db, "one");
        export(&db, &dir.str("backup.db"));
        add_log(&db, "two");
        export(&db, &dir.str("backup.db"));

        assert_eq!(logs(&Connection::open(dir.join("backup.db")).unwrap()), ["one", "two"]);
    }

    #[test]
    fn restoring_saves_the_replaced_data_next_to_the_live_database() {
        let dir = TempDir::new();
        let db = test_db_at(&dir.join("live.db"));
        export(&db, &dir.str("empty.db"));
        add_log(&db, "about to be replaced");

        restore_from(&db, &dir.str("empty.db")).expect("restore");

        assert!(live_logs(&db).is_empty());
        let snapshot = Connection::open(dir.join("live.db.pre-restore.bak")).unwrap();
        assert_eq!(logs(&snapshot), ["about to be replaced"]);
    }

    #[test]
    fn nothing_is_replaced_when_the_safety_copy_cannot_be_written() {
        let dir = TempDir::new();
        let db = test_db_at(&dir.join("live.db"));
        export(&db, &dir.str("empty.db"));
        add_log(&db, "keep me");
        // A folder in the way makes the snapshot file impossible to create.
        std::fs::create_dir(dir.join("live.db.pre-restore.bak")).unwrap();

        assert!(restore_from(&db, &dir.str("empty.db")).is_err());
        assert_eq!(live_logs(&db), ["keep me"]);
    }

    #[test]
    fn invalid_backup_files_are_rejected_without_touching_live_data() {
        let dir = TempDir::new();
        let db = test_db_at(&dir.join("live.db"));
        add_log(&db, "keep me");
        std::fs::write(dir.join("garbage.db"), "this is not a database".repeat(100)).unwrap();
        Connection::open(dir.join("other.db"))
            .unwrap()
            .execute_batch("CREATE TABLE work_logs (id INTEGER);")
            .unwrap();

        for bad in ["garbage.db", "other.db", "missing.db"] {
            assert!(restore_from(&db, &dir.str(bad)).is_err(), "{bad} was accepted");
        }
        assert!(restore_from(&db, "  ").is_err());

        assert_eq!(live_logs(&db), ["keep me"]);
        assert!(!dir.join("missing.db").exists());
    }

    #[test]
    fn a_restore_can_be_undone_from_the_pre_restore_snapshot() {
        let dir = TempDir::new();
        let db = test_db_at(&dir.join("live.db"));
        export(&db, &dir.str("empty.db"));
        add_log(&db, "want this back");
        restore_from(&db, &dir.str("empty.db")).expect("restore");

        restore_from(&db, &dir.str("live.db.pre-restore.bak")).expect("undo");

        assert_eq!(live_logs(&db), ["want this back"]);
    }
}
