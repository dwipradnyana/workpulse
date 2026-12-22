use crate::db::DbState;
use rusqlite::Connection;
use serde::Serialize;
use tauri::State;

/// First steps the user has ever taken, so the "Getting started" card can tick them off.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OnboardingSteps {
    pub has_priority: bool,
    pub has_log: bool,
    pub has_ended_day: bool,
}

/// Deleted rows count too: the step was taken.
fn load_steps(conn: &Connection) -> Result<OnboardingSteps, String> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM priorities),
                EXISTS(SELECT 1 FROM work_logs),
                EXISTS(SELECT 1 FROM shutdown_reviews)",
        [],
        |row| {
            Ok(OnboardingSteps {
                has_priority: row.get(0)?,
                has_log: row.get(1)?,
                has_ended_day: row.get(2)?,
            })
        },
    )
    .map_err(|e| format!("Failed reading onboarding steps: {e}"))
}

#[tauri::command]
pub fn get_onboarding_steps(db: State<'_, DbState>) -> Result<OnboardingSteps, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    load_steps(&conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::test_conn;

    #[test]
    fn each_step_is_ticked_by_its_own_first_use() {
        let conn = test_conn();
        let steps = || {
            let s = load_steps(&conn).unwrap();
            [s.has_priority, s.has_log, s.has_ended_day]
        };
        assert_eq!(steps(), [false, false, false]);

        conn.execute("INSERT INTO priorities (title, target_date) VALUES ('a', '2026-12-22')", []).unwrap();
        assert_eq!(steps(), [true, false, false]);

        conn.execute("INSERT INTO work_logs (content, tags, workday_date) VALUES ('a', '[]', '2026-12-22')", []).unwrap();
        assert_eq!(steps(), [true, true, false]);

        conn.execute("INSERT INTO shutdown_reviews (review_date) VALUES ('2026-12-22')", []).unwrap();
        assert_eq!(steps(), [true, true, true]);
    }

    #[test]
    fn deleting_things_does_not_untick_a_step() {
        let conn = test_conn();
        conn.execute(
            "INSERT INTO priorities (title, target_date, deleted_at) VALUES ('a', '2026-12-22', datetime('now'))",
            [],
        )
        .unwrap();
        assert!(load_steps(&conn).unwrap().has_priority);
    }
}
