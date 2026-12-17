PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA user_version = 1;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    description TEXT NOT NULL,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO schema_migrations (version, description) VALUES
    (1, 'Initial schema with FTS5, soft deletes, standup_brag_docs, and obsidian_sync_state');

CREATE TABLE IF NOT EXISTS priorities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'done', 'parked')),
    target_date TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_priorities_date_status
    ON priorities (target_date, status)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS work_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    content TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    priority_id INTEGER NULL REFERENCES priorities(id) ON DELETE SET NULL,
    workday_date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_work_logs_workday_created
    ON work_logs (workday_date, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE VIRTUAL TABLE IF NOT EXISTS work_logs_fts USING fts5(
    content,
    tags,
    content='work_logs',
    content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS work_logs_ai AFTER INSERT ON work_logs BEGIN
    INSERT INTO work_logs_fts(rowid, content, tags)
    VALUES (new.id, new.content, new.tags);
END;

CREATE TRIGGER IF NOT EXISTS work_logs_ad AFTER DELETE ON work_logs BEGIN
    INSERT INTO work_logs_fts(work_logs_fts, rowid, content, tags)
    VALUES ('delete', old.id, old.content, old.tags);
END;

CREATE TRIGGER IF NOT EXISTS work_logs_au AFTER UPDATE ON work_logs BEGIN
    INSERT INTO work_logs_fts(work_logs_fts, rowid, content, tags)
    VALUES ('delete', old.id, old.content, old.tags);
    INSERT INTO work_logs_fts(rowid, content, tags)
    VALUES (new.id, new.content, new.tags);
END;

CREATE TABLE IF NOT EXISTS focus_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    priority_id INTEGER NULL REFERENCES priorities(id) ON DELETE SET NULL,
    planned_minutes INTEGER NOT NULL,
    accumulated_active_seconds INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'paused', 'completed', 'interrupted')),
    started_at TEXT NOT NULL,
    paused_at TEXT NULL,
    ended_at TEXT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS standup_brag_docs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('standup', 'brag')),
    title TEXT NOT NULL,
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    content_md TEXT NOT NULL,
    source_log_ids TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS meeting_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    meeting_date TEXT NOT NULL,
    raw_input TEXT NOT NULL,
    tldr TEXT NOT NULL DEFAULT '',
    decisions TEXT NOT NULL DEFAULT '[]',
    follow_up_draft TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS meeting_notes_fts USING fts5(
    title,
    raw_input,
    tldr,
    content='meeting_notes',
    content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS meeting_notes_ai AFTER INSERT ON meeting_notes BEGIN
    INSERT INTO meeting_notes_fts(rowid, title, raw_input, tldr)
    VALUES (new.id, new.title, new.raw_input, new.tldr);
END;

CREATE TRIGGER IF NOT EXISTS meeting_notes_ad AFTER DELETE ON meeting_notes BEGIN
    INSERT INTO meeting_notes_fts(meeting_notes_fts, rowid, title, raw_input, tldr)
    VALUES ('delete', old.id, old.title, old.raw_input, old.tldr);
END;

CREATE TRIGGER IF NOT EXISTS meeting_notes_au AFTER UPDATE ON meeting_notes BEGIN
    INSERT INTO meeting_notes_fts(meeting_notes_fts, rowid, title, raw_input, tldr)
    VALUES ('delete', old.id, old.title, old.raw_input, old.tldr);
    INSERT INTO meeting_notes_fts(rowid, title, raw_input, tldr)
    VALUES (new.id, new.title, new.raw_input, new.tldr);
END;

CREATE TABLE IF NOT EXISTS action_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    meeting_id INTEGER NOT NULL REFERENCES meeting_notes(id) ON DELETE CASCADE,
    task TEXT NOT NULL,
    pic TEXT NOT NULL DEFAULT 'not mentioned',
    deadline TEXT NOT NULL DEFAULT 'not mentioned',
    is_mine INTEGER NOT NULL DEFAULT 0,
    promoted_priority_id INTEGER NULL REFERENCES priorities(id) ON DELETE SET NULL,
    done INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS shutdown_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    review_date TEXT NOT NULL UNIQUE,
    small_win TEXT NOT NULL DEFAULT '',
    reflection TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    deleted_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS obsidian_sync_state (
    file_path TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_key TEXT NOT NULL,
    last_hash TEXT NOT NULL,
    synced_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

INSERT OR IGNORE INTO app_settings (key, value) VALUES
    ('work_start', '09:00'),
    ('work_end', '17:30'),
    ('workday_cutoff_hour', '04:00'),
    ('shutdown_reminder_time', '17:30'),
    ('hotkey', 'Ctrl+Alt+Space'),
    ('focus_minutes', '45'),
    ('break_minutes', '10'),
    ('idle_threshold_minutes', '5'),
    ('water_reminder_enabled', 'false'),
    ('eye_rest_enabled', 'false'),
    ('ai_provider', 'none'),
    ('ai_privacy_acknowledged', 'false'),
    ('groq_model', 'llama-3.3-70b-versatile'),
    ('gemini_model', 'gemini-2.5-flash'),
    ('ollama_url', 'http://localhost:11434'),
    ('ollama_model', 'qwen2.5:3b'),
    ('obsidian_sync_enabled', 'false'),
    ('obsidian_vault_path', ''),
    ('obsidian_subfolder', 'WorkPulse'),
    ('theme', 'dark');
