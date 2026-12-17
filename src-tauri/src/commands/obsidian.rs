use crate::db::{current_workday_for_conn, DbState};
use crate::obsidian;
use crate::obsidian::writer::ObsidianSyncReport;
use serde::Serialize;
use tauri::State;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObsidianSyncRecord {
    pub file_path: String,
    pub entity_type: String,
    pub entity_key: String,
    pub synced_at: String,
}

#[tauri::command]
pub fn sync_obsidian_date(
    db: State<'_, DbState>,
    date: Option<String>,
) -> Result<ObsidianSyncReport, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    let effective = date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));
    obsidian::sync_single_daily(&conn, &effective, false)
}

#[tauri::command]
pub fn sync_obsidian_all(db: State<'_, DbState>) -> Result<ObsidianSyncReport, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    obsidian::sync_all(&conn)
}

#[tauri::command]
pub fn list_obsidian_sync_state(db: State<'_, DbState>) -> Result<Vec<ObsidianSyncRecord>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT file_path, entity_type, entity_key, synced_at
             FROM obsidian_sync_state
             ORDER BY synced_at DESC
             LIMIT 100",
        )
        .map_err(|e| format!("Failed querying obsidian_sync_state: {e}"))?;

    let rows = stmt
        .query_map([], |row| {
            Ok(ObsidianSyncRecord {
                file_path: row.get(0)?,
                entity_type: row.get(1)?,
                entity_key: row.get(2)?,
                synced_at: row.get(3)?,
            })
        })
        .map_err(|e| format!("Failed executing obsidian_sync_state query: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping obsidian_sync_state: {e}"))?;

    Ok(rows)
}

#[tauri::command]
pub fn resolve_obsidian_conflict(
    db: State<'_, DbState>,
    file_path: String,
    entity_type: String,
    entity_key: String,
    strategy: String,
) -> Result<(), String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    obsidian::resolve_conflict(&conn, &file_path, &entity_type, &entity_key, &strategy)
}
