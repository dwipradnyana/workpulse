pub mod formatter;
pub mod writer;

use crate::db::get_setting;
use chrono::{DateTime, Local, Utc};
use formatter::{
    format_brag_markdown, format_daily_markdown, format_meeting_markdown, sanitize_windows_filename,
    DailyLogFmt, DailyPriorityFmt, DailyShutdownFmt, MeetingActionFmt,
};
use rusqlite::{params, Connection, OptionalExtension};
use std::path::{Path, PathBuf};
use writer::{
    atomic_write_file, resolve_managed_root, sha256_hex, upsert_sync_state, write_guarded_markdown,
    ObsidianSyncReport, WriteOutcome,
};

fn format_sqlite_utc_to_local_hhmm(raw: &str) -> String {
    let normalized = if raw.contains('T') {
        raw.to_string()
    } else {
        format!("{}Z", raw.replace(' ', "T"))
    };
    if let Ok(dt) = DateTime::parse_from_rfc3339(&normalized) {
        return dt.with_timezone(&Local).format("%H:%M").to_string();
    }
    if let Ok(naive) = chrono::NaiveDateTime::parse_from_str(raw, "%Y-%m-%d %H:%M:%S") {
        let dt = DateTime::<Utc>::from_naive_utc_and_offset(naive, Utc);
        return dt.with_timezone(&Local).format("%H:%M").to_string();
    }
    raw.get(11..16).unwrap_or("00:00").to_string()
}

pub fn render_daily_markdown(conn: &Connection, workday_date: &str) -> Result<String, String> {
    let mut p_stmt = conn
        .prepare(
            "SELECT title, status FROM priorities
             WHERE target_date = ?1 AND status IN ('todo', 'done') AND deleted_at IS NULL
             ORDER BY sort_order ASC, id ASC",
        )
        .map_err(|e| format!("Failed preparing daily priorities for Obsidian: {e}"))?;
    let priorities = p_stmt
        .query_map(params![workday_date], |row| {
            Ok(DailyPriorityFmt {
                title: row.get(0)?,
                status: row.get(1)?,
            })
        })
        .map_err(|e| format!("Failed reading daily priorities: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping daily priorities: {e}"))?;

    let mut l_stmt = conn
        .prepare(
            "SELECT created_at, content FROM work_logs
             WHERE workday_date = ?1 AND deleted_at IS NULL
             ORDER BY created_at ASC, id ASC",
        )
        .map_err(|e| format!("Failed preparing daily logs for Obsidian: {e}"))?;
    let logs = l_stmt
        .query_map(params![workday_date], |row| {
            let created_at: String = row.get(0)?;
            Ok(DailyLogFmt {
                time_hhmm: format_sqlite_utc_to_local_hhmm(&created_at),
                content: row.get(1)?,
            })
        })
        .map_err(|e| format!("Failed reading daily logs: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping daily logs: {e}"))?;

    let shutdown = conn
        .query_row(
            "SELECT small_win, reflection FROM shutdown_reviews
             WHERE review_date = ?1 AND deleted_at IS NULL",
            params![workday_date],
            |row| {
                Ok(DailyShutdownFmt {
                    small_win: row.get(0)?,
                    reflection: row.get(1)?,
                })
            },
        )
        .optional()
        .map_err(|e| format!("Failed reading shutdown review: {e}"))?;

    Ok(format_daily_markdown(
        workday_date,
        &priorities,
        &logs,
        shutdown.as_ref(),
    ))
}

fn render_meeting_markdown_by_id(
    conn: &Connection,
    meeting_id: i64,
) -> Result<(PathBuf, String), String> {
    let (title, meeting_date, tldr, decisions_raw, follow_up) = conn
        .query_row(
            "SELECT title, meeting_date, tldr, decisions, follow_up_draft
             FROM meeting_notes WHERE id = ?1 AND deleted_at IS NULL",
            params![meeting_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                ))
            },
        )
        .map_err(|e| format!("Meeting note #{meeting_id} tidak ditemukan: {e}"))?;

    let decisions: Vec<String> = serde_json::from_str(&decisions_raw).unwrap_or_default();

    let mut a_stmt = conn
        .prepare(
            "SELECT task, pic, deadline, done FROM action_items
             WHERE meeting_id = ?1 AND deleted_at IS NULL
             ORDER BY id ASC",
        )
        .map_err(|e| format!("Failed preparing action items for Obsidian: {e}"))?;
    let action_items = a_stmt
        .query_map(params![meeting_id], |row| {
            Ok(MeetingActionFmt {
                task: row.get(0)?,
                pic: row.get(1)?,
                deadline: row.get(2)?,
                done: row.get::<_, i64>(3)? != 0,
            })
        })
        .map_err(|e| format!("Failed reading action items: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping action items: {e}"))?;

    let safe_title = sanitize_windows_filename(&title);
    let rel = PathBuf::from("Meetings").join(format!("{meeting_date} - {safe_title}.md"));
    let md = format_meeting_markdown(
        &title,
        &meeting_date,
        &tldr,
        &decisions,
        &action_items,
        &follow_up,
    );
    Ok((rel, md))
}

fn render_brag_markdown_by_id(
    conn: &Connection,
    doc_id: i64,
) -> Result<(PathBuf, String), String> {
    let (kind, title, period_start, period_end, content_md) = conn
        .query_row(
            "SELECT kind, title, period_start, period_end, content_md
             FROM standup_brag_docs WHERE id = ?1 AND deleted_at IS NULL",
            params![doc_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                ))
            },
        )
        .map_err(|e| format!("Dokumen Standup/Brag #{doc_id} tidak ditemukan: {e}"))?;

    let safe_title = sanitize_windows_filename(&title);
    let rel = PathBuf::from("Brag").join(format!("{period_end} - {safe_title}.md"));
    let md = format_brag_markdown(&kind, &title, &period_start, &period_end, &content_md);
    Ok((rel, md))
}

fn load_managed_root_from_settings(conn: &Connection) -> Result<PathBuf, String> {
    let vault_path = get_setting(conn, "obsidian_vault_path", "");
    let subfolder = get_setting(conn, "obsidian_subfolder", "WorkPulse");
    resolve_managed_root(&vault_path, &subfolder)
}

pub fn sync_single_daily(
    conn: &Connection,
    workday_date: &str,
    force_overwrite: bool,
) -> Result<ObsidianSyncReport, String> {
    let root = load_managed_root_from_settings(conn)?;
    let mut report = ObsidianSyncReport {
        written: 0,
        skipped_unchanged: 0,
        conflicts: Vec::new(),
        errors: Vec::new(),
    };

    let rel = PathBuf::from("Daily").join(format!("{workday_date}.md"));
    let md = render_daily_markdown(conn, workday_date)?;
    match write_guarded_markdown(
        conn,
        &root,
        &rel,
        "daily",
        workday_date,
        &md,
        force_overwrite,
    )? {
        WriteOutcome::Written => report.written += 1,
        WriteOutcome::Unchanged => report.skipped_unchanged += 1,
        WriteOutcome::Conflict(c) => report.conflicts.push(c),
    }

    Ok(report)
}

pub fn sync_all(conn: &Connection) -> Result<ObsidianSyncReport, String> {
    let root = load_managed_root_from_settings(conn)?;
    let mut report = ObsidianSyncReport {
        written: 0,
        skipped_unchanged: 0,
        conflicts: Vec::new(),
        errors: Vec::new(),
    };

    // 1. Sync all daily dates that have logs, priorities, or shutdown reviews.
    let mut date_stmt = conn
        .prepare(
            "SELECT DISTINCT d FROM (
                SELECT workday_date AS d FROM work_logs WHERE deleted_at IS NULL
                UNION
                SELECT target_date AS d FROM priorities WHERE status IN ('todo', 'done') AND deleted_at IS NULL
                UNION
                SELECT review_date AS d FROM shutdown_reviews WHERE deleted_at IS NULL
            ) ORDER BY d DESC LIMIT 60",
        )
        .map_err(|e| format!("Failed collecting dates for Obsidian sync: {e}"))?;
    let dates = date_stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| format!("Failed querying dates: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed mapping dates: {e}"))?;

    for d in dates {
        let rel = PathBuf::from("Daily").join(format!("{d}.md"));
        match render_daily_markdown(conn, &d).and_then(|md| {
            write_guarded_markdown(conn, &root, &rel, "daily", &d, &md, false)
        }) {
            Ok(WriteOutcome::Written) => report.written += 1,
            Ok(WriteOutcome::Unchanged) => report.skipped_unchanged += 1,
            Ok(WriteOutcome::Conflict(c)) => report.conflicts.push(c),
            Err(e) => report.errors.push(e),
        }
    }

    // 2. Sync all meeting notes.
    let mut m_stmt = conn
        .prepare("SELECT id FROM meeting_notes WHERE deleted_at IS NULL")
        .map_err(|e| format!("Failed querying meeting ids: {e}"))?;
    let m_ids = m_stmt
        .query_map([], |row| row.get::<_, i64>(0))
        .map_err(|e| format!("Failed mapping meeting ids: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed collecting meeting ids: {e}"))?;

    for id in m_ids {
        match render_meeting_markdown_by_id(conn, id).and_then(|(rel, md)| {
            write_guarded_markdown(conn, &root, &rel, "meeting", &id.to_string(), &md, false)
        }) {
            Ok(WriteOutcome::Written) => report.written += 1,
            Ok(WriteOutcome::Unchanged) => report.skipped_unchanged += 1,
            Ok(WriteOutcome::Conflict(c)) => report.conflicts.push(c),
            Err(e) => report.errors.push(e),
        }
    }

    // 3. Sync all standup/brag docs.
    let mut b_stmt = conn
        .prepare("SELECT id FROM standup_brag_docs WHERE deleted_at IS NULL")
        .map_err(|e| format!("Failed querying standup/brag ids: {e}"))?;
    let b_ids = b_stmt
        .query_map([], |row| row.get::<_, i64>(0))
        .map_err(|e| format!("Failed mapping standup/brag ids: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed collecting standup/brag ids: {e}"))?;

    for id in b_ids {
        match render_brag_markdown_by_id(conn, id).and_then(|(rel, md)| {
            write_guarded_markdown(conn, &root, &rel, "brag", &id.to_string(), &md, false)
        }) {
            Ok(WriteOutcome::Written) => report.written += 1,
            Ok(WriteOutcome::Unchanged) => report.skipped_unchanged += 1,
            Ok(WriteOutcome::Conflict(c)) => report.conflicts.push(c),
            Err(e) => report.errors.push(e),
        }
    }

    Ok(report)
}

pub fn resolve_conflict(
    conn: &Connection,
    file_path: &str,
    entity_type: &str,
    entity_key: &str,
    strategy: &str,
) -> Result<(), String> {
    let root = load_managed_root_from_settings(conn)?;
    let (rel, md) = match entity_type {
        "daily" => (
            PathBuf::from("Daily").join(format!("{entity_key}.md")),
            render_daily_markdown(conn, entity_key)?,
        ),
        "meeting" => {
            let id: i64 = entity_key
                .parse()
                .map_err(|_| "ID meeting pada sync state tidak valid.".to_string())?;
            render_meeting_markdown_by_id(conn, id)?
        }
        "brag" => {
            let id: i64 = entity_key
                .parse()
                .map_err(|_| "ID brag doc pada sync state tidak valid.".to_string())?;
            render_brag_markdown_by_id(conn, id)?
        }
        _ => return Err("Tipe entitas sync tidak dikenal.".to_string()),
    };

    match strategy {
        "overwrite" => {
            write_guarded_markdown(conn, &root, &rel, entity_type, entity_key, &md, true)?;
            Ok(())
        }
        "conflict_copy" => {
            let target = Path::new(file_path);
            let stem = target
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("note");
            let copy_path = target.with_file_name(format!("{stem}.workpulse-copy.md"));
            atomic_write_file(&copy_path, &md)?;
            Ok(())
        }
        "keep_obsidian" => {
            let disk_bytes = std::fs::read(file_path)
                .map_err(|e| format!("Gagal membaca file Obsidian: {e}"))?;
            let disk_hash = sha256_hex(&disk_bytes);
            upsert_sync_state(conn, file_path, entity_type, entity_key, &disk_hash)?;
            Ok(())
        }
        _ => Err("Strategi konflik tidak valid. Gunakan 'overwrite', 'conflict_copy', atau 'keep_obsidian'.".to_string()),
    }
}
