use crate::db::{current_workday_for_conn, DbState};
use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

const MAX_DAILY_PRIORITIES: i64 = 3;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Priority {
    pub id: i64,
    pub title: String,
    pub status: String,
    pub target_date: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrioritiesPayload {
    pub workday_date: String,
    pub today: Vec<Priority>,
    pub parked: Vec<Priority>,
}

fn active_priority_count(conn: &Connection, target_date: &str) -> Result<i64, String> {
    conn.query_row(
        "SELECT COUNT(*) FROM priorities
         WHERE target_date = ?1 AND status IN ('todo', 'done') AND deleted_at IS NULL",
        params![target_date],
        |row| row.get(0),
    )
    .map_err(|e| format!("Failed counting active priorities: {e}"))
}

fn emit_priorities_changed(app: &AppHandle) {
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "priorities" }));
}

#[tauri::command]
pub fn list_priorities(
    state: State<'_, DbState>,
    workday_date: Option<String>,
) -> Result<PrioritiesPayload, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let effective_date = workday_date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));

    let mut today_stmt = conn
        .prepare(
            "SELECT id, title, status, target_date, sort_order, created_at, updated_at
             FROM priorities
             WHERE target_date = ?1 AND status IN ('todo', 'done') AND deleted_at IS NULL
             ORDER BY sort_order ASC, id ASC",
        )
        .map_err(|e| format!("Failed preparing today priorities query: {e}"))?;

    let today = today_stmt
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
        .map_err(|e| format!("Failed querying today priorities: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping today priorities: {e}"))?;

    let mut parked_stmt = conn
        .prepare(
            "SELECT id, title, status, target_date, sort_order, created_at, updated_at
             FROM priorities
             WHERE status = 'parked' AND deleted_at IS NULL
             ORDER BY updated_at DESC, id DESC
             LIMIT 30",
        )
        .map_err(|e| format!("Failed preparing parked priorities query: {e}"))?;

    let parked = parked_stmt
        .query_map([], |row| {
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
        .map_err(|e| format!("Failed querying parked priorities: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping parked priorities: {e}"))?;

    Ok(PrioritiesPayload {
        workday_date: effective_date,
        today,
        parked,
    })
}

#[tauri::command]
pub fn create_priority(
    app: AppHandle,
    state: State<'_, DbState>,
    title: String,
    target_date: Option<String>,
) -> Result<Priority, String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err("Judul prioritas tidak boleh kosong.".to_string());
    }

    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let effective_date = target_date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));

    let count = active_priority_count(&conn, &effective_date)?;
    if count >= MAX_DAILY_PRIORITIES {
        return Err(
            "Maksimal 3 prioritas aktif per hari. Selesaikan atau park salah satu terlebih dahulu."
                .to_string(),
        );
    }

    conn.execute(
        "INSERT INTO priorities (title, status, target_date, sort_order)
         VALUES (?1, 'todo', ?2, ?3)",
        params![trimmed, effective_date, count],
    )
    .map_err(|e| format!("Failed inserting priority: {e}"))?;

    let id = conn.last_insert_rowid();
    let created = conn
        .query_row(
            "SELECT id, title, status, target_date, sort_order, created_at, updated_at
             FROM priorities WHERE id = ?1",
            params![id],
            |row| {
                Ok(Priority {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    status: row.get(2)?,
                    target_date: row.get(3)?,
                    sort_order: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            },
        )
        .map_err(|e| format!("Failed loading created priority: {e}"))?;

    drop(conn);
    emit_priorities_changed(&app);
    Ok(created)
}

#[tauri::command]
pub fn update_priority(
    app: AppHandle,
    state: State<'_, DbState>,
    id: i64,
    title: String,
) -> Result<(), String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err("Judul prioritas tidak boleh kosong.".to_string());
    }

    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    conn.execute(
        "UPDATE priorities
         SET title = ?1, updated_at = datetime('now')
         WHERE id = ?2 AND deleted_at IS NULL",
        params![trimmed, id],
    )
    .map_err(|e| format!("Failed updating priority: {e}"))?;

    drop(conn);
    emit_priorities_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn toggle_priority(app: AppHandle, state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    conn.execute(
        "UPDATE priorities
         SET status = CASE WHEN status = 'done' THEN 'todo' ELSE 'done' END,
             updated_at = datetime('now')
         WHERE id = ?1 AND deleted_at IS NULL AND status IN ('todo', 'done')",
        params![id],
    )
    .map_err(|e| format!("Failed toggling priority: {e}"))?;

    drop(conn);
    emit_priorities_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn park_priority(app: AppHandle, state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    conn.execute(
        "UPDATE priorities
         SET status = 'parked', updated_at = datetime('now')
         WHERE id = ?1 AND deleted_at IS NULL",
        params![id],
    )
    .map_err(|e| format!("Failed parking priority: {e}"))?;

    drop(conn);
    emit_priorities_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn promote_priority(
    app: AppHandle,
    state: State<'_, DbState>,
    id: i64,
    target_date: Option<String>,
) -> Result<(), String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let effective_date = target_date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));

    let count = active_priority_count(&conn, &effective_date)?;
    if count >= MAX_DAILY_PRIORITIES {
        return Err(
            "Today sudah punya 3 prioritas aktif. Selesaikan atau park salah satu dulu."
                .to_string(),
        );
    }

    conn.execute(
        "UPDATE priorities
         SET status = 'todo', target_date = ?1, sort_order = ?2, updated_at = datetime('now')
         WHERE id = ?3 AND deleted_at IS NULL",
        params![effective_date, count, id],
    )
    .map_err(|e| format!("Failed promoting priority: {e}"))?;

    drop(conn);
    emit_priorities_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn delete_priority(app: AppHandle, state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    conn.execute(
        "UPDATE priorities
         SET deleted_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?1 AND deleted_at IS NULL",
        params![id],
    )
    .map_err(|e| format!("Failed deleting priority: {e}"))?;

    drop(conn);
    emit_priorities_changed(&app);
    Ok(())
}
