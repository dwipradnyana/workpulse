const RESERVED_WINDOWS_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Sanitizes arbitrary titles into safe Windows filenames (no forbidden chars, trailing dots/spaces, or reserved names).
pub fn sanitize_windows_filename(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_dash = false;

    for ch in raw.trim().chars() {
        let forbidden = matches!(ch, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
            || ch.is_control();
        if forbidden {
            if !prev_dash {
                out.push('-');
                prev_dash = true;
            }
        } else {
            out.push(ch);
            prev_dash = ch == '-';
        }
    }

    let trimmed = out.trim_matches(|c: char| c == ' ' || c == '.' || c == '-');
    let mut safe: String = trimmed.chars().take(80).collect();
    safe = safe
        .trim_end_matches(|c: char| c == ' ' || c == '.')
        .to_string();

    if safe.is_empty() {
        return "untitled".to_string();
    }

    let stem_upper = safe.split('.').next().unwrap_or("").to_ascii_uppercase();
    if RESERVED_WINDOWS_NAMES.contains(&stem_upper.as_str()) {
        safe = format!("note-{safe}");
    }

    safe
}

pub struct DailyPriorityFmt {
    pub title: String,
    pub status: String,
}

pub struct DailyLogFmt {
    pub time_hhmm: String,
    pub content: String,
}

pub struct DailyShutdownFmt {
    pub small_win: String,
    pub reflection: String,
}

pub fn format_daily_markdown(
    workday_date: &str,
    priorities: &[DailyPriorityFmt],
    logs: &[DailyLogFmt],
    shutdown: Option<&DailyShutdownFmt>,
) -> String {
    let mut md = format!(
        "---\ndate: {workday_date}\nsource: workpulse\ntags: [workpulse, daily-log]\n---\n\n# Workday — {workday_date}\n\n## Top Priorities\n"
    );

    if priorities.is_empty() {
        md.push_str("- _Belum ada prioritas tercatat._\n");
    } else {
        for p in priorities {
            let mark = if p.status == "done" { "x" } else { " " };
            md.push_str(&format!("- [{mark}] {}\n", p.title));
        }
    }

    md.push_str("\n## Work Log\n");
    if logs.is_empty() {
        md.push_str("- _Belum ada catatan kerja._\n");
    } else {
        for l in logs {
            md.push_str(&format!("- `{}` — {}\n", l.time_hhmm, l.content));
        }
    }

    if let Some(rev) = shutdown {
        md.push_str("\n## Shutdown Review\n");
        if !rev.small_win.trim().is_empty() {
            md.push_str(&format!("- **Small Win:** {}\n", rev.small_win.trim()));
        }
        if !rev.reflection.trim().is_empty() {
            md.push_str(&format!("- **Reflection:** {}\n", rev.reflection.trim()));
        }
    }

    md
}

pub struct MeetingActionFmt {
    pub task: String,
    pub pic: String,
    pub deadline: String,
    pub done: bool,
}

pub fn format_meeting_markdown(
    title: &str,
    meeting_date: &str,
    tldr: &str,
    decisions: &[String],
    action_items: &[MeetingActionFmt],
    follow_up_draft: &str,
) -> String {
    let mut md = format!(
        "---\ndate: {meeting_date}\nsource: workpulse\ntags: [workpulse, meeting]\n---\n\n# {title}\n\n## TL;DR\n{tldr}\n\n## Decisions\n"
    );

    if decisions.is_empty() {
        md.push_str("- _Tidak ada keputusan khusus._\n");
    } else {
        for d in decisions {
            md.push_str(&format!("- {d}\n"));
        }
    }

    md.push_str("\n## Action Items\n| Status | Task | PIC | Deadline |\n| :--- | :--- | :--- | :--- |\n");
    if action_items.is_empty() {
        md.push_str("| — | _Tidak ada action item_ | — | — |\n");
    } else {
        for item in action_items {
            let status = if item.done { "Done" } else { "Open" };
            let task = item.task.replace('|', "\\|");
            let pic = item.pic.replace('|', "\\|");
            let deadline = item.deadline.replace('|', "\\|");
            md.push_str(&format!("| {status} | {task} | {pic} | {deadline} |\n"));
        }
    }

    if !follow_up_draft.trim().is_empty() {
        md.push_str(&format!("\n## Follow-up Draft\n{}\n", follow_up_draft.trim()));
    }

    md
}

pub fn format_brag_markdown(
    kind: &str,
    title: &str,
    period_start: &str,
    period_end: &str,
    content_md: &str,
) -> String {
    format!(
        "---\nkind: {kind}\nperiod_start: {period_start}\nperiod_end: {period_end}\nsource: workpulse\ntags: [workpulse, {kind}]\n---\n\n# {title}\n\n{content_md}\n"
    )
}
