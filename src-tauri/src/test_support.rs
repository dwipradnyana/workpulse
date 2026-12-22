//! Helpers shared by the unit tests.

use crate::db::DbState;
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;

fn with_schema(conn: Connection) -> Connection {
    conn.execute_batch(include_str!("db/schema.sql")).expect("schema");
    conn
}

pub fn test_conn() -> Connection {
    with_schema(Connection::open_in_memory().expect("in-memory db"))
}

pub fn test_db() -> DbState {
    DbState {
        conn: Mutex::new(test_conn()),
        db_path: PathBuf::new(),
    }
}

pub fn test_db_at(path: &Path) -> DbState {
    DbState {
        conn: Mutex::new(with_schema(Connection::open(path).expect("file db"))),
        db_path: path.to_path_buf(),
    }
}

/// A unique folder under the system temp directory, removed on drop.
pub struct TempDir(PathBuf);

impl TempDir {
    pub fn new() -> Self {
        static NEXT: AtomicU32 = AtomicU32::new(0);
        let n = NEXT.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!("workpulse-test-{}-{n}", std::process::id()));
        std::fs::create_dir_all(&path).expect("temp dir");
        Self(path)
    }

    pub fn join(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }

    pub fn str(&self, name: &str) -> String {
        self.join(name).to_string_lossy().into_owned()
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
