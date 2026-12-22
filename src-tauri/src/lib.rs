pub mod ai;
pub mod commands;
pub mod db;
pub mod focus;
#[cfg(windows)]
mod notification_identity;
pub mod obsidian;
#[cfg(test)]
mod test_support;
pub mod tray;

use commands::settings::{shortcut_not_working, HotkeyStatus, RuntimeState};
use focus::FocusRuntime;
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use tauri::{Manager, RunEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            let db_state = db::init_db(app.handle())
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;

            // Before anything below can send a notification.
            #[cfg(windows)]
            notification_identity::register(app.handle());

            let (saved_hotkey, default_focus_minutes) = {
                let conn = db_state
                    .conn
                    .lock()
                    .map_err(|_| std::io::Error::new(std::io::ErrorKind::Other, "DB lock failed"))?;
                (
                    db::get_setting(&conn, "hotkey", "Ctrl+Alt+Space"),
                    db::get_setting(&conn, "focus_minutes", "45")
                        .parse::<i64>()
                        .unwrap_or(45),
                )
            };

            let pending_recovery = focus::load_pending_recovery(&db_state);

            app.manage(db_state);
            app.manage(FocusRuntime::idle_with_recovery(
                default_focus_minutes,
                pending_recovery,
            ));

            let mut initial_status = HotkeyStatus {
                shortcut: saved_hotkey.clone(),
                registered: false,
                error: None,
            };

            #[cfg(desktop)]
            {
                app.handle().plugin(
                    tauri_plugin_global_shortcut::Builder::new()
                        .with_handler(|app_handle, _shortcut, event| {
                            if event.state == ShortcutState::Pressed {
                                tray::toggle_quick_capture_window(app_handle);
                            }
                        })
                        .build(),
                )?;

                match saved_hotkey.parse::<Shortcut>() {
                    Ok(parsed) => match app.global_shortcut().register(parsed) {
                        Ok(()) => {
                            initial_status.registered = true;
                        }
                        Err(err) => {
                            eprintln!("Warning: shortcut '{saved_hotkey}' failed to register: {err}");
                            initial_status.error = Some(shortcut_not_working(&saved_hotkey));
                            let _ = tray::send_notification(
                                app.handle(),
                                "Quick Log shortcut isn't working",
                                "Another app may be using it. Choose a different one in Settings.",
                            );
                        }
                    },
                    Err(_) => {
                        initial_status.error = Some(format!(
                            "Invalid shortcut format '{saved_hotkey}'. Choose another combination in Settings."
                        ));
                    }
                }
            }

            app.manage(RuntimeState {
                hotkey_status: Mutex::new(initial_status),
                pending_shutdown: Mutex::new(None),
                last_shutdown_notified_date: Mutex::new(None),
            });

            tray::setup_tray(app.handle())?;
            focus::spawn_focus_ticker(app.handle().clone());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::health_check,
            commands::system::send_test_notification,
            commands::system::show_main_window,
            commands::system::toggle_quick_capture,
            commands::system::hide_quick_capture,
            commands::priorities::list_priorities,
            commands::priorities::create_priority,
            commands::priorities::update_priority,
            commands::priorities::toggle_priority,
            commands::priorities::park_priority,
            commands::priorities::promote_priority,
            commands::priorities::delete_priority,
            commands::logs::list_logs,
            commands::logs::create_log,
            commands::logs::update_log,
            commands::logs::delete_log,
            commands::logs::search_logs,
            commands::settings::get_settings,
            commands::settings::update_settings,
            commands::settings::save_ai_api_key,
            commands::settings::delete_ai_api_key,
            commands::settings::update_hotkey,
            commands::settings::consume_shutdown_prompt,
            commands::focus::get_focus_state,
            commands::focus::start_focus,
            commands::focus::pause_focus,
            commands::focus::resume_focus,
            commands::focus::stop_focus,
            commands::focus::recover_interrupted_focus,
            commands::ai::generate_standup,
            commands::ai::extract_meeting_notes,
            commands::ai::polish_message,
            commands::ai::test_ai_connection,
            commands::ai::save_standup_brag,
            commands::ai::list_standup_brags,
            commands::ai::delete_standup_brag,
            commands::ai::save_meeting_note,
            commands::ai::list_meeting_notes,
            commands::ai::promote_action_item,
            commands::ai::delete_meeting_note,
            commands::obsidian::sync_obsidian_date,
            commands::obsidian::sync_obsidian_all,
            commands::obsidian::list_obsidian_sync_state,
            commands::obsidian::resolve_obsidian_conflict,
            commands::shutdown::get_shutdown_summary,
            commands::shutdown::complete_shutdown,
            commands::shutdown::skip_shutdown,
            commands::shutdown::get_morning_carryover,
            commands::backup::export_db_backup,
            commands::backup::restore_db_backup,
            commands::undo::undo_delete,
            commands::onboarding::get_onboarding_steps,
        ])
        .build(tauri::generate_context!())
        .expect("error while building WorkPulse tauri application");

    app.run(|_app_handle, event| {
        if let RunEvent::ExitRequested { api, .. } = event {
            if !tray::ALLOW_EXIT.load(Ordering::SeqCst) {
                api.prevent_exit();
            }
        }
    });
}
