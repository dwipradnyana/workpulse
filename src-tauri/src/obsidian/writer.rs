use super::formatter::sanitize_windows_filename;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SyncConflict {
    pub file_path: String,
    pub entity_type: String,
    pub entity_key: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObsidianSyncReport {
    pub written: usize,
    pub skipped_unchanged: usize,
    pub conflicts: Vec<SyncConflict>,
    pub errors: Vec<String>,
}

pub enum WriteOutcome {
    Written,
    Unchanged,
    Conflict(SyncConflict),
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// Validates the Obsidian Vault root and returns `<vault>/<sanitized_subfolder>`.
pub fn resolve_managed_root(vault_path: &str, subfolder: &str) -> Result<PathBuf, String> {
    let trimmed = vault_path.trim();
    if trimmed.is_empty() {
        return Err("Obsidian Vault folder is not configured in Obsidian Sync.".to_string());
    }
    let vault = Path::new(trimmed);
    if !vault.exists() || !vault.is_dir() {
        return Err(format!("Vault folder not found: {trimmed}"));
    }

    let safe_sub = sanitize_windows_filename(if subfolder.trim().is_empty() {
        "WorkPulse"
    } else {
        subfolder
    });
    let root = vault.join(&safe_sub);
    fs::create_dir_all(&root)
        .map_err(|e| format!("Failed to create '{safe_sub}' folder in Vault: {e}"))?;
    Ok(root)
}

fn ensure_within_root(root: &Path, rel_path: &Path) -> Result<PathBuf, String> {
    for comp in rel_path.components() {
        if matches!(comp, Component::ParentDir | Component::RootDir | Component::Prefix(_)) {
            return Err("Target path escapes the managed WorkPulse folder.".to_string());
        }
    }
    Ok(root.join(rel_path))
}

pub fn atomic_write_file(target: &Path, content: &str) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create Obsidian subfolder: {e}"))?;
    }

    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("note.md");
    let tmp_path = target.with_file_name(format!(".{file_name}.workpulse.tmp"));

    fs::write(&tmp_path, content.as_bytes())
        .map_err(|e| format!("Failed to write temporary file: {e}"))?;

    // On Windows, fs::rename replaces an existing target file since Rust 1.x/std on modern NTFS,
    // though removing old target or handling fallback keeps it reliable across filesystems.
    if let Err(err) = fs::rename(&tmp_path, target) {
        if target.exists() {
            let _ = fs::remove_file(target);
            fs::rename(&tmp_path, target)
                .map_err(|e2| format!("Failed atomic file rename: {e2}"))?;
        } else {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("Failed atomic file rename: {err}"));
        }
    }

    Ok(())
}

/// Sync-state value recorded when the user keeps their Obsidian edit over `declined_content`.
/// It never equals a file hash, so the edit stays protected and newer app data conflicts again.
pub fn kept_marker(declined_content: &str) -> String {
    format!("kept:{}", sha256_hex(declined_content.as_bytes()))
}

/// Picks `<folder>/<stem>.md`, or `<stem> (2).md` and so on when another entry already owns
/// that file. Compared case-insensitively because Windows filenames are.
pub fn unique_note_path(
    conn: &Connection,
    managed_root: &Path,
    folder: &str,
    stem: &str,
    entity_type: &str,
    entity_key: &str,
) -> Result<PathBuf, String> {
    let mut n = 1;
    loop {
        let name = if n == 1 {
            format!("{stem}.md")
        } else {
            format!("{stem} ({n}).md")
        };
        let rel = Path::new(folder).join(name);
        let taken: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM obsidian_sync_state
                 WHERE file_path = ?1 COLLATE NOCASE
                   AND NOT (entity_type = ?2 AND entity_key = ?3))",
                params![managed_root.join(&rel).to_string_lossy(), entity_type, entity_key],
                |row| row.get(0),
            )
            .map_err(|e| format!("Failed to read Obsidian sync state: {e}"))?;
        if !taken {
            return Ok(rel);
        }
        n += 1;
    }
}

/// Writes Markdown safely using SHA-256 hash comparison against `obsidian_sync_state`
/// so manual edits made inside Obsidian are never silently overwritten.
pub fn write_guarded_markdown(
    conn: &Connection,
    managed_root: &Path,
    rel_subpath: &Path,
    entity_type: &str,
    entity_key: &str,
    content: &str,
    force_overwrite: bool,
) -> Result<WriteOutcome, String> {
    let target = ensure_within_root(managed_root, rel_subpath)?;
    let target_str = target.to_string_lossy().to_string();
    let new_hash = sha256_hex(content.as_bytes());

    let last_hash: Option<String> = conn
        .query_row(
            "SELECT last_hash FROM obsidian_sync_state WHERE file_path = ?1",
            params![target_str],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to read Obsidian sync state: {e}"))?;

    if target.exists() {
        let disk_bytes = fs::read(&target)
            .map_err(|e| format!("Failed to read Obsidian file '{target_str}': {e}"))?;
        let disk_hash = sha256_hex(&disk_bytes);

        if disk_hash == new_hash {
            if last_hash.as_deref() != Some(new_hash.as_str()) {
                upsert_sync_state(conn, &target_str, entity_type, entity_key, &new_hash)?;
            }
            return Ok(WriteOutcome::Unchanged);
        }

        // The user kept their own edit over exactly this app version: don't ask again.
        if !force_overwrite && last_hash.as_deref() == Some(kept_marker(content).as_str()) {
            return Ok(WriteOutcome::Unchanged);
        }

        if !force_overwrite && last_hash.as_deref() != Some(disk_hash.as_str()) {
            return Ok(WriteOutcome::Conflict(SyncConflict {
                file_path: target_str,
                entity_type: entity_type.to_string(),
                entity_key: entity_key.to_string(),
            }));
        }
    }

    atomic_write_file(&target, content)?;
    upsert_sync_state(conn, &target_str, entity_type, entity_key, &new_hash)?;
    Ok(WriteOutcome::Written)
}

pub fn upsert_sync_state(
    conn: &Connection,
    file_path: &str,
    entity_type: &str,
    entity_key: &str,
    last_hash: &str,
) -> Result<(), String> {
    conn.execute(
        "INSERT INTO obsidian_sync_state (file_path, entity_type, entity_key, last_hash, synced_at)
         VALUES (?1, ?2, ?3, ?4, datetime('now'))
         ON CONFLICT(file_path) DO UPDATE SET
           entity_type = excluded.entity_type,
           entity_key = excluded.entity_key,
           last_hash = excluded.last_hash,
           synced_at = datetime('now')",
        params![file_path, entity_type, entity_key, last_hash],
    )
    .map_err(|e| format!("Failed to save obsidian_sync_state: {e}"))?;
    Ok(())
}
