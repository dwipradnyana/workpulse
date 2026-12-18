use crate::db::{current_workday_for_conn, DbState};
use rusqlite::{params, types::Value, Connection, Row};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WorkLog {
    pub id: i64,
    pub content: String,
    pub tags: Vec<String>,
    pub priority_id: Option<i64>,
    pub priority_title: Option<String>,
    pub workday_date: String,
    pub created_at: String,
    pub updated_at: String,
}

fn normalize_tags(content: &str, extra_tags: Option<Vec<String>>) -> Vec<String> {
    let mut tags = Vec::new();

    for token in content.split_whitespace() {
        if let Some(raw) = token.strip_prefix('#') {
            let cleaned: String = raw
                .chars()
                .take_while(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
                .collect();
            if !cleaned.is_empty() {
                let tag = format!("#{}", cleaned.to_lowercase());
                if !tags.contains(&tag) {
                    tags.push(tag);
                }
            }
        }
    }

    if let Some(extra) = extra_tags {
        for raw in extra {
            let trimmed = raw.trim().trim_start_matches('#');
            if !trimmed.is_empty() {
                let tag = format!("#{}", trimmed.to_lowercase());
                if !tags.contains(&tag) {
                    tags.push(tag);
                }
            }
        }
    }

    tags
}

fn build_fts_query(raw: &str) -> Option<String> {
    let terms: Vec<String> = raw
        .split_whitespace()
        .filter_map(|token| {
            let cleaned: String = token
                .trim_start_matches('#')
                .chars()
                .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
                .collect();
            if cleaned.is_empty() {
                None
            } else {
                Some(format!("\"{cleaned}\"*"))
            }
        })
        .collect();

    if terms.is_empty() {
        None
    } else {
        Some(terms.join(" AND "))
    }
}

fn map_work_log_row(row: &Row<'_>) -> rusqlite::Result<WorkLog> {
    let tags_json: String = row.get(2)?;
    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();

    Ok(WorkLog {
        id: row.get(0)?,
        content: row.get(1)?,
        tags,
        priority_id: row.get(3)?,
        priority_title: row.get(4)?,
        workday_date: row.get(5)?,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
    })
}

fn emit_logs_changed(app: &AppHandle) {
    let _ = app.emit("data:changed", serde_json::json!({ "scope": "logs" }));
}

#[tauri::command]
pub fn list_logs(
    state: State<'_, DbState>,
    workday_date: Option<String>,
    tag_filter: Option<String>,
) -> Result<Vec<WorkLog>, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let effective_date = workday_date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));

    let normalized_tag = tag_filter
        .map(|t| t.trim().to_lowercase())
        .filter(|t| !t.is_empty() && t != "all");

    let mut stmt = conn
        .prepare(
            "SELECT l.id, l.content, l.tags, l.priority_id, p.title, l.workday_date, l.created_at, l.updated_at
             FROM work_logs l
             LEFT JOIN priorities p ON p.id = l.priority_id AND p.deleted_at IS NULL
             WHERE l.workday_date = ?1 AND l.deleted_at IS NULL
             ORDER BY l.created_at DESC, l.id DESC",
        )
        .map_err(|e| format!("Failed preparing list_logs query: {e}"))?;

    let mut logs = stmt
        .query_map(params![effective_date], map_work_log_row)
        .map_err(|e| format!("Failed executing list_logs query: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping work_logs: {e}"))?;

    if let Some(tag) = normalized_tag {
        let needle = if tag.starts_with('#') {
            tag
        } else {
            format!("#{tag}")
        };
        logs.retain(|l| l.tags.iter().any(|t| t == &needle));
    }

    Ok(logs)
}

#[tauri::command]
pub fn create_log(
    app: AppHandle,
    state: State<'_, DbState>,
    content: String,
    tags: Option<Vec<String>>,
    priority_id: Option<i64>,
    workday_date: Option<String>,
) -> Result<WorkLog, String> {
    let trimmed = content.trim();
    if trimmed.is_empty() {
        return Err("Log entry cannot be empty.".to_string());
    }

    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let effective_date = workday_date
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| current_workday_for_conn(&conn));

    let normalized_tags = normalize_tags(trimmed, tags);
    let tags_json = serde_json::to_string(&normalized_tags)
        .map_err(|e| format!("Failed serializing tags: {e}"))?;

    conn.execute(
        "INSERT INTO work_logs (content, tags, priority_id, workday_date)
         VALUES (?1, ?2, ?3, ?4)",
        params![trimmed, tags_json, priority_id, effective_date],
    )
    .map_err(|e| format!("Failed creating work log: {e}"))?;

    let id = conn.last_insert_rowid();
    let created = conn
        .query_row(
            "SELECT l.id, l.content, l.tags, l.priority_id, p.title, l.workday_date, l.created_at, l.updated_at
             FROM work_logs l
             LEFT JOIN priorities p ON p.id = l.priority_id AND p.deleted_at IS NULL
             WHERE l.id = ?1",
            params![id],
            map_work_log_row,
        )
        .map_err(|e| format!("Failed loading created log: {e}"))?;

    drop(conn);
    emit_logs_changed(&app);
    Ok(created)
}

#[tauri::command]
pub fn update_log(
    app: AppHandle,
    state: State<'_, DbState>,
    id: i64,
    content: String,
    tags: Option<Vec<String>>,
    priority_id: Option<i64>,
) -> Result<(), String> {
    let trimmed = content.trim();
    if trimmed.is_empty() {
        return Err("Log entry cannot be empty.".to_string());
    }

    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let normalized_tags = normalize_tags(trimmed, tags);
    let tags_json = serde_json::to_string(&normalized_tags)
        .map_err(|e| format!("Failed serializing tags: {e}"))?;

    conn.execute(
        "UPDATE work_logs
         SET content = ?1, tags = ?2, priority_id = ?3, updated_at = datetime('now')
         WHERE id = ?4 AND deleted_at IS NULL",
        params![trimmed, tags_json, priority_id, id],
    )
    .map_err(|e| format!("Failed updating work log: {e}"))?;

    drop(conn);
    emit_logs_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn delete_log(app: AppHandle, state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    conn.execute(
        "UPDATE work_logs
         SET deleted_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?1 AND deleted_at IS NULL",
        params![id],
    )
    .map_err(|e| format!("Failed deleting work log: {e}"))?;

    drop(conn);
    emit_logs_changed(&app);
    Ok(())
}

/// Full-text, tag and date search over work logs. The tag filter runs in SQL, before
/// the 200-row limit, so older matches are never cut off by newer non-matching logs.
pub(crate) fn query_search_logs(
    conn: &Connection,
    query: Option<String>,
    tag_filter: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<Vec<WorkLog>, String> {
    let fts_expr = query.as_deref().and_then(build_fts_query);

    let mut sql = String::from(
        "SELECT l.id, l.content, l.tags, l.priority_id, p.title, l.workday_date, l.created_at, l.updated_at
         FROM work_logs l
         LEFT JOIN priorities p ON p.id = l.priority_id AND p.deleted_at IS NULL ",
    );
    let mut conditions = vec!["l.deleted_at IS NULL".to_string()];
    let mut bind_values: Vec<Value> = Vec::new();

    if let Some(expr) = fts_expr {
        sql.push_str("JOIN work_logs_fts ON work_logs_fts.rowid = l.id ");
        bind_values.push(Value::Text(expr));
        conditions.push(format!("work_logs_fts MATCH ?{}", bind_values.len()));
    }

    if let Some(tag) = tag_filter
        .map(|t| t.trim().to_lowercase())
        .filter(|t| !t.is_empty() && t != "all")
    {
        let needle = if tag.starts_with('#') { tag } else { format!("#{tag}") };
        bind_values.push(Value::Text(needle));
        conditions.push(format!(
            "EXISTS (SELECT 1 FROM json_each(l.tags) WHERE json_each.value = ?{})",
            bind_values.len()
        ));
    }

    if let Some(from) = date_from.filter(|s| !s.trim().is_empty()) {
        bind_values.push(Value::Text(from));
        conditions.push(format!("l.workday_date >= ?{}", bind_values.len()));
    }

    if let Some(to) = date_to.filter(|s| !s.trim().is_empty()) {
        bind_values.push(Value::Text(to));
        conditions.push(format!("l.workday_date <= ?{}", bind_values.len()));
    }

    sql.push_str("WHERE ");
    sql.push_str(&conditions.join(" AND "));
    sql.push_str(" ORDER BY l.workday_date DESC, l.created_at DESC, l.id DESC LIMIT 200");

    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("Failed preparing search_logs query: {e}"))?;

    let logs = stmt
        .query_map(rusqlite::params_from_iter(bind_values.iter()), map_work_log_row)
        .map_err(|e| format!("Failed executing search_logs query: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping search_logs: {e}"))?;

    Ok(logs)
}

#[tauri::command]
pub fn search_logs(
    state: State<'_, DbState>,
    query: Option<String>,
    tag_filter: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<Vec<WorkLog>, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    query_search_logs(&conn, query, tag_filter, date_from, date_to)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    #[test]
    fn tag_filter_finds_old_matches_beyond_the_result_limit() {
        let conn = Connection::open_in_memory().expect("in-memory db");
        conn.execute_batch(include_str!("../db/schema.sql")).expect("schema");
        conn.execute(
            "INSERT INTO work_logs (content, tags, workday_date) VALUES ('Old win', '[\"#win\"]', '2026-01-01')",
            [],
        )
        .unwrap();
        for i in 0..250 {
            conn.execute(
                "INSERT INTO work_logs (content, tags, workday_date) VALUES (?1, '[\"#note\"]', '2026-12-16')",
                params![format!("Note {i}")],
            )
            .unwrap();
        }

        let found = query_search_logs(&conn, None, Some("#win".to_string()), None, None).unwrap();

        assert_eq!(found.len(), 1);
        assert_eq!(found[0].content, "Old win");
    }
}
