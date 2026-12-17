use crate::ai;
use crate::db::{current_workday_for_conn, get_setting, DbState};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StandupBragDoc {
    pub id: i64,
    pub kind: String,
    pub title: String,
    pub period_start: String,
    pub period_end: String,
    pub content_md: String,
    pub source_log_ids: Vec<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedStandupResult {
    pub content_md: String,
    pub provider: String,
    pub model: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PolishedMessageResult {
    pub output: String,
    pub provider: String,
    pub model: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ActionItemRecord {
    pub id: i64,
    pub meeting_id: i64,
    pub task: String,
    pub pic: String,
    pub deadline: String,
    pub is_mine: bool,
    pub promoted_priority_id: Option<i64>,
    pub done: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedMeetingResponse {
    pub tldr: String,
    pub decisions: Vec<String>,
    pub action_items: Vec<ai::ExtractedActionItem>,
    pub follow_up_draft: String,
    pub provider: String,
    pub model: String,
    pub retries_used: u8,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MeetingNoteRecord {
    pub id: i64,
    pub title: String,
    pub meeting_date: String,
    pub raw_input: String,
    pub tldr: String,
    pub decisions: Vec<String>,
    pub follow_up_draft: String,
    pub action_items: Vec<ActionItemRecord>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionItemInput {
    pub task: String,
    pub pic: String,
    pub deadline: String,
    pub is_mine: bool,
}

fn emit_changed(app: &AppHandle, scope: &str) {
    let _ = app.emit("data:changed", serde_json::json!({ "scope": scope }));
}

#[tauri::command]
pub async fn generate_standup(
    db: State<'_, DbState>,
    kind: String,
    period_start: String,
    period_end: String,
    raw_input: String,
) -> Result<GeneratedStandupResult, String> {
    let trimmed_input = raw_input.trim();
    if trimmed_input.is_empty() {
        return Err("Tidak ada catatan kerja yang dipilih untuk dirangkum.".to_string());
    }

    let cfg = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        ai::load_active_config(&conn)?
    };

    let system_prompt = ai::prompts::standup_system_prompt(&kind);
    let user_prompt =
        ai::prompts::build_standup_user_prompt(&kind, &period_start, &period_end, trimmed_input);

    let content_md = ai::complete_with_config(&cfg, system_prompt, &user_prompt, 0.2).await?;

    Ok(GeneratedStandupResult {
        content_md,
        provider: cfg.provider,
        model: cfg.model,
    })
}

#[tauri::command]
pub async fn extract_meeting_notes(
    db: State<'_, DbState>,
    title: String,
    meeting_date: String,
    raw_text: String,
) -> Result<ExtractedMeetingResponse, String> {
    let trimmed_raw = raw_text.trim();
    if trimmed_raw.is_empty() {
        return Err("Catatan rapat tidak boleh kosong.".to_string());
    }

    let cfg = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        ai::load_active_config(&conn)?
    };

    let effective_title = if title.trim().is_empty() {
        "Meeting Notes"
    } else {
        title.trim()
    };

    let (extracted, retries_used) =
        ai::extract_meeting_with_retry(&cfg, effective_title, &meeting_date, trimmed_raw).await?;

    Ok(ExtractedMeetingResponse {
        tldr: extracted.tldr,
        decisions: extracted.decisions,
        action_items: extracted.action_items,
        follow_up_draft: extracted.follow_up_draft,
        provider: cfg.provider,
        model: cfg.model,
        retries_used,
    })
}

#[tauri::command]
pub async fn polish_message(
    db: State<'_, DbState>,
    draft: String,
    tone: String,
    lang: String,
) -> Result<PolishedMessageResult, String> {
    let trimmed = draft.trim();
    if trimmed.is_empty() {
        return Err("Draf pesan tidak boleh kosong.".to_string());
    }

    let cfg = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        ai::load_active_config(&conn)?
    };

    let sys = ai::prompts::polisher_system_prompt(&tone, &lang);
    let output = ai::complete_with_config(&cfg, &sys, trimmed, 0.3).await?;

    Ok(PolishedMessageResult {
        output,
        provider: cfg.provider,
        model: cfg.model,
    })
}

#[tauri::command]
pub async fn test_ai_connection(
    db: State<'_, DbState>,
    provider_override: Option<String>,
) -> Result<String, String> {
    let (provider, model, ollama_url, api_key) = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        let provider = provider_override
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| get_setting(&conn, "ai_provider", "none"));

        match provider.as_str() {
            "groq" => {
                let model = get_setting(&conn, "groq_model", "llama-3.3-70b-versatile");
                let key = ai::load_secret("groq_api_key")?
                    .ok_or_else(|| "API key Groq belum tersimpan.".to_string())?;
                (provider, model, String::new(), Some(key))
            }
            "gemini" => {
                let model = get_setting(&conn, "gemini_model", "gemini-2.5-flash");
                let key = ai::load_secret("gemini_api_key")?
                    .ok_or_else(|| "API key Gemini belum tersimpan.".to_string())?;
                (provider, model, String::new(), Some(key))
            }
            "ollama" => {
                let model = get_setting(&conn, "ollama_model", "qwen2.5:3b");
                let url = get_setting(&conn, "ollama_url", "http://localhost:11434");
                (provider, model, url, None)
            }
            _ => return Err("Pilih provider AI (Groq, Gemini, atau Ollama) terlebih dahulu.".to_string()),
        }
    };

    match provider.as_str() {
        "groq" => ai::groq::test_connection(api_key.as_deref().unwrap_or(""), &model).await,
        "gemini" => ai::gemini::test_connection(api_key.as_deref().unwrap_or(""), &model).await,
        "ollama" => ai::ollama::test_connection(&ollama_url, &model).await,
        _ => Err("Provider AI tidak dikenal.".to_string()),
    }
}

#[tauri::command]
pub fn save_meeting_note(
    app: AppHandle,
    db: State<'_, DbState>,
    id: Option<i64>,
    title: String,
    meeting_date: String,
    raw_input: String,
    tldr: String,
    decisions: Vec<String>,
    follow_up_draft: String,
    action_items: Vec<ActionItemInput>,
) -> Result<MeetingNoteRecord, String> {
    let trimmed_title = title.trim();
    if trimmed_title.is_empty() {
        return Err("Judul rapat tidak boleh kosong.".to_string());
    }

    let decisions_json = serde_json::to_string(&decisions)
        .map_err(|e| format!("Failed serializing decisions: {e}"))?;

    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed starting transaction: {e}"))?;

    let meeting_id = if let Some(existing_id) = id {
        tx.execute(
            "UPDATE meeting_notes
             SET title = ?1, meeting_date = ?2, raw_input = ?3, tldr = ?4,
                 decisions = ?5, follow_up_draft = ?6, updated_at = datetime('now')
             WHERE id = ?7 AND deleted_at IS NULL",
            params![
                trimmed_title,
                meeting_date,
                raw_input,
                tldr,
                decisions_json,
                follow_up_draft,
                existing_id
            ],
        )
        .map_err(|e| format!("Failed updating meeting note: {e}"))?;

        tx.execute(
            "UPDATE action_items SET deleted_at = datetime('now'), updated_at = datetime('now')
             WHERE meeting_id = ?1 AND deleted_at IS NULL",
            params![existing_id],
        )
        .map_err(|e| format!("Failed replacing action items: {e}"))?;

        existing_id
    } else {
        tx.execute(
            "INSERT INTO meeting_notes (title, meeting_date, raw_input, tldr, decisions, follow_up_draft)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                trimmed_title,
                meeting_date,
                raw_input,
                tldr,
                decisions_json,
                follow_up_draft
            ],
        )
        .map_err(|e| format!("Failed saving meeting note: {e}"))?;
        tx.last_insert_rowid()
    };

    for item in action_items {
        let task = item.task.trim();
        if task.is_empty() {
            continue;
        }
        let pic = if item.pic.trim().is_empty() {
            "tidak disebut"
        } else {
            item.pic.trim()
        };
        let deadline = if item.deadline.trim().is_empty() {
            "tidak disebut"
        } else {
            item.deadline.trim()
        };
        tx.execute(
            "INSERT INTO action_items (meeting_id, task, pic, deadline, is_mine)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![meeting_id, task, pic, deadline, if item.is_mine { 1 } else { 0 }],
        )
        .map_err(|e| format!("Failed saving action item: {e}"))?;
    }

    tx.commit()
        .map_err(|e| format!("Failed committing meeting note: {e}"))?;

    let record = load_single_meeting(&conn, meeting_id)?;
    drop(conn);
    emit_changed(&app, "meetings");
    Ok(record)
}

fn load_action_items_for_meeting(
    conn: &rusqlite::Connection,
    meeting_id: i64,
) -> Result<Vec<ActionItemRecord>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, meeting_id, task, pic, deadline, is_mine, promoted_priority_id, done
             FROM action_items
             WHERE meeting_id = ?1 AND deleted_at IS NULL
             ORDER BY id ASC",
        )
        .map_err(|e| format!("Failed preparing action items query: {e}"))?;

    let rows = stmt
        .query_map(params![meeting_id], |row| {
            Ok(ActionItemRecord {
                id: row.get(0)?,
                meeting_id: row.get(1)?,
                task: row.get(2)?,
                pic: row.get(3)?,
                deadline: row.get(4)?,
                is_mine: row.get::<_, i64>(5)? != 0,
                promoted_priority_id: row.get(6)?,
                done: row.get::<_, i64>(7)? != 0,
            })
        })
        .map_err(|e| format!("Failed querying action items: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping action items: {e}"))?;

    Ok(rows)
}

fn load_single_meeting(
    conn: &rusqlite::Connection,
    meeting_id: i64,
) -> Result<MeetingNoteRecord, String> {
    let mut record = conn
        .query_row(
            "SELECT id, title, meeting_date, raw_input, tldr, decisions, follow_up_draft, created_at, updated_at
             FROM meeting_notes WHERE id = ?1",
            params![meeting_id],
            |row| {
                let dec_raw: String = row.get(5)?;
                let decisions: Vec<String> = serde_json::from_str(&dec_raw).unwrap_or_default();
                Ok(MeetingNoteRecord {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    meeting_date: row.get(2)?,
                    raw_input: row.get(3)?,
                    tldr: row.get(4)?,
                    decisions,
                    follow_up_draft: row.get(6)?,
                    action_items: Vec::new(),
                    created_at: row.get(7)?,
                    updated_at: row.get(8)?,
                })
            },
        )
        .map_err(|e| format!("Failed loading meeting note: {e}"))?;

    record.action_items = load_action_items_for_meeting(conn, meeting_id)?;
    Ok(record)
}

#[tauri::command]
pub fn list_meeting_notes(
    db: State<'_, DbState>,
    query: Option<String>,
) -> Result<Vec<MeetingNoteRecord>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let fts_terms: Option<String> = query.as_deref().and_then(|raw| {
        let terms: Vec<String> = raw
            .split_whitespace()
            .filter_map(|t| {
                let cleaned: String = t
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
    });

    let ids: Vec<i64> = if let Some(expr) = fts_terms {
        let mut stmt = conn
            .prepare(
                "SELECT m.id FROM meeting_notes m
                 JOIN meeting_notes_fts ON meeting_notes_fts.rowid = m.id
                 WHERE m.deleted_at IS NULL AND meeting_notes_fts MATCH ?1
                 ORDER BY m.meeting_date DESC, m.id DESC
                 LIMIT 50",
            )
            .map_err(|e| format!("Failed preparing FTS meeting search: {e}"))?;
        let mapped = stmt
            .query_map(params![expr], |row| row.get(0))
            .map_err(|e| format!("Failed executing FTS meeting search: {e}"))?;
        mapped
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed mapping meeting ids: {e}"))?
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT id FROM meeting_notes
                 WHERE deleted_at IS NULL
                 ORDER BY meeting_date DESC, id DESC
                 LIMIT 50",
            )
            .map_err(|e| format!("Failed preparing list_meeting_notes: {e}"))?;
        let mapped = stmt
            .query_map([], |row| row.get(0))
            .map_err(|e| format!("Failed querying meeting notes: {e}"))?;
        mapped
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed mapping meeting ids: {e}"))?
    };

    let mut result = Vec::with_capacity(ids.len());
    for id in ids {
        result.push(load_single_meeting(&conn, id)?);
    }
    Ok(result)
}

#[tauri::command]
pub fn promote_action_item(
    app: AppHandle,
    db: State<'_, DbState>,
    action_item_id: i64,
) -> Result<i64, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let workday_date = current_workday_for_conn(&conn);
    let active_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM priorities
             WHERE target_date = ?1 AND status IN ('todo', 'done') AND deleted_at IS NULL",
            params![workday_date],
            |row| row.get(0),
        )
        .map_err(|e| format!("Failed counting priorities: {e}"))?;

    if active_count >= 3 {
        return Err(
            "Today sudah punya 3 prioritas aktif. Selesaikan atau park salah satu terlebih dahulu."
                .to_string(),
        );
    }

    let task: String = conn
        .query_row(
            "SELECT task FROM action_items WHERE id = ?1 AND deleted_at IS NULL",
            params![action_item_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("Action item tidak ditemukan: {e}"))?;

    conn.execute(
        "INSERT INTO priorities (title, status, target_date, sort_order)
         VALUES (?1, 'todo', ?2, ?3)",
        params![task, workday_date, active_count],
    )
    .map_err(|e| format!("Failed promoting action item to priority: {e}"))?;

    let priority_id = conn.last_insert_rowid();
    conn.execute(
        "UPDATE action_items SET promoted_priority_id = ?1, is_mine = 1, updated_at = datetime('now')
         WHERE id = ?2",
        params![priority_id, action_item_id],
    )
    .map_err(|e| format!("Failed linking promoted priority: {e}"))?;

    drop(conn);
    emit_changed(&app, "priorities");
    emit_changed(&app, "meetings");
    Ok(priority_id)
}

#[tauri::command]
pub fn delete_meeting_note(
    app: AppHandle,
    db: State<'_, DbState>,
    id: i64,
) -> Result<(), String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    conn.execute(
        "UPDATE meeting_notes
         SET deleted_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?1 AND deleted_at IS NULL",
        params![id],
    )
    .map_err(|e| format!("Failed deleting meeting note: {e}"))?;

    drop(conn);
    emit_changed(&app, "meetings");
    Ok(())
}

#[tauri::command]
pub fn save_standup_brag(
    app: AppHandle,
    db: State<'_, DbState>,
    id: Option<i64>,
    kind: String,
    title: String,
    period_start: String,
    period_end: String,
    content_md: String,
    source_log_ids: Vec<i64>,
) -> Result<StandupBragDoc, String> {
    let trimmed_title = title.trim();
    let trimmed_content = content_md.trim();
    if trimmed_title.is_empty() || trimmed_content.is_empty() {
        return Err("Judul dan isi ringkasan tidak boleh kosong.".to_string());
    }
    let normalized_kind = if kind == "brag" { "brag" } else { "standup" };
    let ids_json = serde_json::to_string(&source_log_ids)
        .map_err(|e| format!("Failed serializing source log ids: {e}"))?;

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let saved_id = if let Some(existing_id) = id {
        conn.execute(
            "UPDATE standup_brag_docs
             SET kind = ?1, title = ?2, period_start = ?3, period_end = ?4,
                 content_md = ?5, source_log_ids = ?6, updated_at = datetime('now')
             WHERE id = ?7 AND deleted_at IS NULL",
            params![
                normalized_kind,
                trimmed_title,
                period_start,
                period_end,
                trimmed_content,
                ids_json,
                existing_id
            ],
        )
        .map_err(|e| format!("Failed updating standup/brag doc: {e}"))?;
        existing_id
    } else {
        conn.execute(
            "INSERT INTO standup_brag_docs (kind, title, period_start, period_end, content_md, source_log_ids)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                normalized_kind,
                trimmed_title,
                period_start,
                period_end,
                trimmed_content,
                ids_json
            ],
        )
        .map_err(|e| format!("Failed saving standup/brag doc: {e}"))?;
        conn.last_insert_rowid()
    };

    let doc = conn
        .query_row(
            "SELECT id, kind, title, period_start, period_end, content_md, source_log_ids, created_at, updated_at
             FROM standup_brag_docs WHERE id = ?1",
            params![saved_id],
            |row| {
                let ids_raw: String = row.get(6)?;
                let ids: Vec<i64> = serde_json::from_str(&ids_raw).unwrap_or_default();
                Ok(StandupBragDoc {
                    id: row.get(0)?,
                    kind: row.get(1)?,
                    title: row.get(2)?,
                    period_start: row.get(3)?,
                    period_end: row.get(4)?,
                    content_md: row.get(5)?,
                    source_log_ids: ids,
                    created_at: row.get(7)?,
                    updated_at: row.get(8)?,
                })
            },
        )
        .map_err(|e| format!("Failed loading saved standup/brag doc: {e}"))?;

    drop(conn);
    emit_changed(&app, "standup");
    Ok(doc)
}

#[tauri::command]
pub fn list_standup_brags(db: State<'_, DbState>) -> Result<Vec<StandupBragDoc>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, kind, title, period_start, period_end, content_md, source_log_ids, created_at, updated_at
             FROM standup_brag_docs
             WHERE deleted_at IS NULL
             ORDER BY updated_at DESC, id DESC
             LIMIT 50",
        )
        .map_err(|e| format!("Failed preparing list_standup_brags: {e}"))?;

    let rows = stmt
        .query_map([], |row| {
            let ids_raw: String = row.get(6)?;
            let ids: Vec<i64> = serde_json::from_str(&ids_raw).unwrap_or_default();
            Ok(StandupBragDoc {
                id: row.get(0)?,
                kind: row.get(1)?,
                title: row.get(2)?,
                period_start: row.get(3)?,
                period_end: row.get(4)?,
                content_md: row.get(5)?,
                source_log_ids: ids,
                created_at: row.get(7)?,
                updated_at: row.get(8)?,
            })
        })
        .map_err(|e| format!("Failed querying standup_brag_docs: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping standup_brag_docs: {e}"))?;

    Ok(rows)
}

#[tauri::command]
pub fn delete_standup_brag(
    app: AppHandle,
    db: State<'_, DbState>,
    id: i64,
) -> Result<(), String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;

    conn.execute(
        "UPDATE standup_brag_docs
         SET deleted_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?1 AND deleted_at IS NULL",
        params![id],
    )
    .map_err(|e| format!("Failed deleting standup/brag doc: {e}"))?;

    drop(conn);
    emit_changed(&app, "standup");
    Ok(())
}
