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
        return Err("Path tujuan backup tidak boleh kosong.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let mut dst_conn = Connection::open(trimmed)
        .map_err(|e| format!("Gagal membuat file backup '{trimmed}': {e}"))?;

    let backup = Backup::new(&*conn, &mut dst_conn)
        .map_err(|e| format!("Gagal memulai backup SQLite: {e}"))?;

    backup
        .run_to_completion(64, Duration::from_millis(10), None)
        .map_err(|e| format!("Gagal menyelesaikan backup SQLite: {e}"))?;

    Ok(trimmed.to_string())
}

/// Validates and restores a WorkPulse SQLite backup into the active database safely on Windows.
#[tauri::command]
pub fn restore_db_backup(
    app: AppHandle,
    db: State<'_, DbState>,
    src_path: String,
) -> Result<(), String> {
    let trimmed = src_path.trim();
    if trimmed.is_empty() || !Path::new(trimmed).exists() {
        return Err("File backup tidak ditemukan.".to_string());
    }

    let src_conn = Connection::open(trimmed)
        .map_err(|e| format!("Gagal membuka file backup '{trimmed}': {e}"))?;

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
                "File bukan backup WorkPulse yang valid (tabel '{required_table}' tidak ditemukan)."
            ));
        }
    }

    let mut live_conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    // Create a safety pre-restore snapshot alongside the live DB first.
    let pre_restore_path = db.db_path.with_extension("db.pre-restore.bak");
    if let Ok(mut pre_conn) = Connection::open(&pre_restore_path) {
        if let Ok(pre_backup) = Backup::new(&*live_conn, &mut pre_conn) {
            let _ = pre_backup.run_to_completion(64, Duration::from_millis(5), None);
        }
    }

    {
        // `restore` borrows `live_conn` mutably; keep it in its own scope so the
        // borrow ends before the lock guard is dropped.
        let restore = Backup::new(&src_conn, &mut *live_conn)
            .map_err(|e| format!("Gagal memulai restore SQLite: {e}"))?;

        restore
            .run_to_completion(64, Duration::from_millis(10), None)
            .map_err(|e| format!("Gagal menyelesaikan restore SQLite: {e}"))?;
    }

    drop(live_conn);
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "all" }));
    Ok(())
}
