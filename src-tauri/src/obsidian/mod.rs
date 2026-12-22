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
    atomic_write_file, kept_marker, resolve_managed_root, unique_note_path, upsert_sync_state,
    write_guarded_markdown, ObsidianSyncReport, WriteOutcome,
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
    root: &Path,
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
        .map_err(|e| format!("Meeting note #{meeting_id} not found: {e}"))?;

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
    let stem = format!("{meeting_date} - {safe_title}");
    let rel = unique_note_path(conn, root, "Meetings", &stem, "meeting", &meeting_id.to_string())?;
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
    root: &Path,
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
        .map_err(|e| format!("Standup/Brag doc #{doc_id} not found: {e}"))?;

    let safe_title = sanitize_windows_filename(&title);
    let stem = format!("{period_end} - {safe_title}");
    let rel = unique_note_path(conn, root, "Brag", &stem, "brag", &doc_id.to_string())?;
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
        match render_meeting_markdown_by_id(conn, &root, id).and_then(|(rel, md)| {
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
        match render_brag_markdown_by_id(conn, &root, id).and_then(|(rel, md)| {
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
                .map_err(|_| "Invalid meeting ID in sync state.".to_string())?;
            render_meeting_markdown_by_id(conn, &root, id)?
        }
        "brag" => {
            let id: i64 = entity_key
                .parse()
                .map_err(|_| "Invalid brag doc ID in sync state.".to_string())?;
            render_brag_markdown_by_id(conn, &root, id)?
        }
        _ => return Err("Unknown sync entity type.".to_string()),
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
            let target = root.join(&rel).to_string_lossy().to_string();
            upsert_sync_state(conn, &target, entity_type, entity_key, &kept_marker(&md))?;
            Ok(())
        }
        _ => Err("Invalid conflict resolution strategy. Expected 'overwrite', 'conflict_copy', or 'keep_obsidian'.".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::set_setting;
    use crate::test_support::{test_conn, TempDir};
    use std::fs;

    const DAY: &str = "2026-12-16";

    fn vault() -> (TempDir, Connection) {
        let dir = TempDir::new();
        let conn = test_conn();
        set_setting(&conn, "obsidian_vault_path", &dir.str("")).unwrap();
        (dir, conn)
    }

    fn add_log(conn: &Connection, content: &str) {
        conn.execute(
            "INSERT INTO work_logs (content, tags, workday_date) VALUES (?1, '[]', ?2)",
            params![content, DAY],
        )
        .expect("insert log");
    }

    fn add_meeting(conn: &Connection, title: &str, tldr: &str) {
        conn.execute(
            "INSERT INTO meeting_notes (title, meeting_date, raw_input, tldr) VALUES (?1, ?2, '', ?3)",
            params![title, DAY, tldr],
        )
        .expect("insert meeting");
    }

    fn daily_file(dir: &TempDir) -> PathBuf {
        dir.join("WorkPulse").join("Daily").join(format!("{DAY}.md"))
    }

    fn sync(conn: &Connection) -> ObsidianSyncReport {
        sync_single_daily(conn, DAY, false).expect("sync")
    }

    fn read_all(dir: &TempDir, folder: &str) -> String {
        fs::read_dir(dir.join("WorkPulse").join(folder))
            .unwrap()
            .map(|e| fs::read_to_string(e.unwrap().path()).unwrap())
            .collect()
    }

    /// Syncs once, edits the file by hand, then changes the app data so the next sync conflicts.
    fn conflicted() -> (TempDir, Connection, PathBuf) {
        let (dir, conn) = vault();
        add_log(&conn, "First log");
        sync(&conn);
        let file = daily_file(&dir);
        fs::write(&file, "my own notes").unwrap();
        add_log(&conn, "Second log");
        (dir, conn, file)
    }

    fn resolve(conn: &Connection, file: &Path, strategy: &str) -> Result<(), String> {
        resolve_conflict(conn, &file.to_string_lossy(), "daily", DAY, strategy)
    }

    #[test]
    fn syncs_new_logs_into_a_file_nobody_edited() {
        let (dir, conn) = vault();
        add_log(&conn, "First log");
        assert_eq!(sync(&conn).written, 1);
        assert_eq!(sync(&conn).skipped_unchanged, 1);

        add_log(&conn, "Second log");
        assert_eq!(sync(&conn).written, 1);

        let text = fs::read_to_string(daily_file(&dir)).unwrap();
        assert!(text.contains("First log") && text.contains("Second log"));
    }

    #[test]
    fn manual_edits_are_reported_as_a_conflict_and_never_overwritten() {
        let (_dir, conn, file) = conflicted();

        let single = sync(&conn);
        let all = sync_all(&conn).expect("sync all");

        for report in [single, all] {
            assert_eq!(report.written, 0);
            assert_eq!(report.conflicts.len(), 1);
            assert_eq!(report.conflicts[0].entity_key, DAY);
        }
        assert_eq!(fs::read_to_string(&file).unwrap(), "my own notes");
    }

    #[test]
    fn a_file_that_existed_before_the_first_sync_is_not_overwritten() {
        let (dir, conn) = vault();
        let file = daily_file(&dir);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(&file, "already here").unwrap();
        add_log(&conn, "First log");

        assert_eq!(sync(&conn).conflicts.len(), 1);
        assert_eq!(fs::read_to_string(&file).unwrap(), "already here");
    }

    #[test]
    fn resolving_with_overwrite_takes_the_app_version_and_ends_the_conflict() {
        let (_dir, conn, file) = conflicted();

        resolve(&conn, &file, "overwrite").unwrap();

        assert!(fs::read_to_string(&file).unwrap().contains("Second log"));
        assert!(sync(&conn).conflicts.is_empty());
    }

    #[test]
    fn resolving_with_a_copy_keeps_both_versions() {
        let (_dir, conn, file) = conflicted();

        resolve(&conn, &file, "conflict_copy").unwrap();

        assert_eq!(fs::read_to_string(&file).unwrap(), "my own notes");
        let copy = file.with_file_name(format!("{DAY}.workpulse-copy.md"));
        assert!(fs::read_to_string(copy).unwrap().contains("Second log"));
    }

    #[test]
    fn an_unknown_strategy_changes_nothing() {
        let (_dir, conn, file) = conflicted();

        assert!(resolve(&conn, &file, "whatever").is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), "my own notes");
    }

    #[test]
    fn choosing_keep_obsidian_protects_the_edit_from_later_syncs() {
        let (_dir, conn, file) = conflicted();
        resolve(&conn, &file, "keep_obsidian").unwrap();

        // Nothing new in the app: the choice stands and is not asked again.
        let report = sync(&conn);
        assert_eq!((report.written, report.conflicts.len()), (0, 0));

        // New app data: ask again rather than overwrite.
        add_log(&conn, "Third log");
        let report = sync(&conn);
        assert_eq!((report.written, report.conflicts.len()), (0, 1));
        assert_eq!(fs::read_to_string(&file).unwrap(), "my own notes");
    }

    #[test]
    fn meeting_titles_with_forbidden_characters_are_saved() {
        let (dir, conn) = vault();
        add_meeting(&conn, "API: Auth/v2?", "Agreed");

        let report = sync_all(&conn).expect("sync");

        assert!(report.errors.is_empty(), "{:?}", report.errors);
        let file = dir.join("WorkPulse").join("Meetings").join(format!("{DAY} - API- Auth-v2.md"));
        assert!(fs::read_to_string(file).unwrap().contains("# API: Auth/v2?"));
    }

    #[test]
    fn two_meetings_with_the_same_title_and_date_both_reach_the_vault() {
        let (dir, conn) = vault();
        add_meeting(&conn, "Daily sync", "Morning summary");
        add_meeting(&conn, "Daily sync", "Afternoon summary");

        sync_all(&conn).expect("sync");

        let all = read_all(&dir, "Meetings");
        assert!(all.contains("Morning summary") && all.contains("Afternoon summary"));
        // Each meeting keeps its own file on later syncs.
        let again = sync_all(&conn).expect("sync");
        assert_eq!((again.written, again.skipped_unchanged, again.conflicts.len()), (0, 2, 0));
    }

    #[test]
    fn a_meeting_lost_to_the_old_name_clash_is_written_on_the_next_sync() {
        let (dir, conn) = vault();
        add_meeting(&conn, "Daily sync", "Morning summary");
        add_meeting(&conn, "Daily sync", "Afternoon summary");
        // v0.1.0 left one shared file, owned by whichever meeting synced last.
        let root = resolve_managed_root(&dir.str(""), "WorkPulse").unwrap();
        let (_, md) = render_meeting_markdown_by_id(&conn, &root, 2).unwrap();
        let shared = Path::new("Meetings").join(format!("{DAY} - Daily sync.md"));
        write_guarded_markdown(&conn, &root, &shared, "meeting", "2", &md, false).unwrap();

        let report = sync_all(&conn).expect("sync");

        assert_eq!((report.written, report.skipped_unchanged), (1, 1));
        let all = read_all(&dir, "Meetings");
        assert!(all.contains("Morning summary") && all.contains("Afternoon summary"));
    }

    #[test]
    fn two_brag_docs_with_the_same_title_and_period_both_reach_the_vault() {
        let (dir, conn) = vault();
        // Windows filenames ignore case, so these two clash as well.
        for (title, body) in [("Weekly", "First body"), ("weekly", "Second body")] {
            conn.execute(
                "INSERT INTO standup_brag_docs (kind, title, period_start, period_end, content_md)
                 VALUES ('brag', ?1, ?2, ?2, ?3)",
                params![title, DAY, body],
            )
            .unwrap();
        }

        let report = sync_all(&conn).expect("sync");

        assert_eq!((report.written, report.conflicts.len()), (2, 0));
        let all = read_all(&dir, "Brag");
        assert!(all.contains("First body") && all.contains("Second body"));
    }

    #[test]
    fn filenames_avoid_everything_windows_rejects() {
        assert_eq!(sanitize_windows_filename("a\\b*c"), "a-b-c");
        assert_eq!(sanitize_windows_filename("Notes. "), "Notes");
        assert_eq!(sanitize_windows_filename("con"), "note-con");
        assert_eq!(sanitize_windows_filename("LPT1.txt"), "note-LPT1.txt");
        assert_eq!(sanitize_windows_filename("???"), "untitled");
        assert_eq!(sanitize_windows_filename(&"x".repeat(300)).len(), 80);
    }

    #[test]
    fn writes_cannot_escape_the_managed_folder() {
        let (dir, conn) = vault();
        let root = dir.join("WorkPulse");
        fs::create_dir_all(&root).unwrap();

        let result = write_guarded_markdown(&conn, &root, Path::new("../escaped.md"), "daily", DAY, "x", true);

        assert!(result.is_err());
        assert!(!dir.join("escaped.md").exists());
    }

    #[test]
    fn a_missing_vault_is_an_error_and_is_not_created() {
        let (dir, conn) = vault();
        set_setting(&conn, "obsidian_vault_path", &dir.str("gone")).unwrap();

        assert!(sync_single_daily(&conn, DAY, false).is_err());
        assert!(!dir.join("gone").exists());
    }
}
