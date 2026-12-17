use chrono::{Duration, Local, NaiveTime};
use rusqlite::{params, Connection, OptionalExtension};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

pub struct DbState {
    pub conn: Mutex<Connection>,
    pub db_path: PathBuf,
}

/// Initializes the local SQLite database inside the app data directory and applies migrations.
pub fn init_db(app: &AppHandle) -> Result<DbState, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;

    fs::create_dir_all(&data_dir)
        .map_err(|e| format!("Failed to create app data dir: {e}"))?;

    let db_path = data_dir.join("workpulse.db");
    let conn = Connection::open(&db_path)
        .map_err(|e| format!("Failed to open SQLite database: {e}"))?;

    migrate_schema(&conn)?;

    Ok(DbState {
        conn: Mutex::new(conn),
        db_path,
    })
}

fn migrate_schema(conn: &Connection) -> Result<(), String> {
    let user_version: i64 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|e| format!("Failed reading schema version: {e}"))?;

    if user_version == 0 {
        // Check whether a Phase 0 pre-release database already exists without v1 columns.
        let has_legacy_logs: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='work_logs')",
                [],
                |row| row.get(0),
            )
            .unwrap_or(false);

        if has_legacy_logs {
            let has_workday_col: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM pragma_table_info('work_logs') WHERE name='workday_date')",
                    [],
                    |row| row.get(0),
                )
                .unwrap_or(false);

            if !has_workday_col {
                // Early Phase 0 skeleton had no user data tables populated; recreate cleanly for v1.
                conn.execute_batch(
                    "DROP TABLE IF EXISTS action_items;
                     DROP TABLE IF EXISTS meeting_notes;
                     DROP TABLE IF EXISTS focus_sessions;
                     DROP TABLE IF EXISTS work_logs;
                     DROP TABLE IF EXISTS priorities;
                     DROP TABLE IF EXISTS shutdown_reviews;",
                )
                .map_err(|e| format!("Failed upgrading Phase 0 tables: {e}"))?;
            }
        }
    }

    conn.execute_batch(include_str!("schema.sql"))
        .map_err(|e| format!("Failed to run database migrations: {e}"))?;

    Ok(())
}

pub fn get_setting(conn: &Connection, key: &str, default_val: &str) -> String {
    conn.query_row(
        "SELECT value FROM app_settings WHERE key = ?1",
        params![key],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .ok()
    .flatten()
    .unwrap_or_else(|| default_val.to_string())
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| format!("Failed updating setting '{key}': {e}"))?;
    Ok(())
}

/// Computes the logical workday date (YYYY-MM-DD) using the configured cutoff hour (default 04:00).
/// Work done after midnight but before the cutoff stays attached to the previous workday.
pub fn compute_workday_date(cutoff_hh_mm: &str) -> String {
    let cutoff = NaiveTime::parse_from_str(cutoff_hh_mm.trim(), "%H:%M")
        .unwrap_or_else(|_| NaiveTime::from_hms_opt(4, 0, 0).expect("valid fallback time"));
    let now = Local::now();
    let date = if now.time() < cutoff {
        now.date_naive() - Duration::days(1)
    } else {
        now.date_naive()
    };
    date.format("%Y-%m-%d").to_string()
}

pub fn current_workday_for_conn(conn: &Connection) -> String {
    let cutoff = get_setting(conn, "workday_cutoff_hour", "04:00");
    compute_workday_date(&cutoff)
}
