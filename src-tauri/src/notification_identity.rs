//! Windows drops notifications from apps it doesn't know, without reporting an error. The
//! installer makes WorkPulse known through its Start menu shortcut; the portable .exe has none.

use std::path::Path;
use tauri::{AppHandle, Manager};
use windows_registry::{Result, CURRENT_USER};

const APP_IDS: &str = r"Software\Classes\AppUserModelId";

/// Makes this app known to Windows, so its notifications are shown with its name and icon.
pub fn register(app: &AppHandle) {
    let icon = app
        .path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join("notification-icon.png"))
        .filter(|path| std::fs::write(path, include_bytes!("../icons/128x128.png")).is_ok());

    let config = app.config();
    let name = config.product_name.as_deref().unwrap_or("WorkPulse");
    if let Err(err) = register_at(APP_IDS, &config.identifier, name, icon.as_deref()) {
        eprintln!("Warning: notifications may not be shown: {err}");
    }
}

fn register_at(root: &str, app_id: &str, name: &str, icon: Option<&Path>) -> Result<()> {
    let key = CURRENT_USER.create(format!(r"{root}\{app_id}"))?;
    key.set_string("DisplayName", name)?;
    if let Some(icon) = icon {
        key.set_string("IconUri", icon.to_string_lossy())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_app_is_registered_with_its_name_and_icon_on_every_start() {
        let root = format!(r"Software\WorkPulseTest-{}", std::process::id());

        register_at(&root, "com.example.app", "Old name", None).unwrap();
        register_at(&root, "com.example.app", "WorkPulse", Some(Path::new(r"C:\icon.png"))).unwrap();

        let key = CURRENT_USER.open(format!(r"{root}\com.example.app")).unwrap();
        let saved = (key.get_string("DisplayName"), key.get_string("IconUri"));
        CURRENT_USER.remove_tree(&root).unwrap();
        assert_eq!(saved.0.unwrap(), "WorkPulse");
        assert_eq!(saved.1.unwrap(), r"C:\icon.png");
    }
}
