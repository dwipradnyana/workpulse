pub mod gemini;
pub mod groq;
pub mod ollama;
pub mod prompts;

use crate::db::get_setting;
use keyring::Entry;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};

const KEYRING_SERVICE: &str = "com.workpulse.desktop";

pub fn key_account_for(provider: &str) -> &'static str {
    match provider {
        "gemini" => "gemini_api_key",
        _ => "groq_api_key",
    }
}

pub fn save_secret(account: &str, secret: &str) -> Result<(), String> {
    let trimmed = secret.trim();
    if trimmed.is_empty() {
        return Err("API key tidak boleh kosong.".to_string());
    }
    let entry = Entry::new(KEYRING_SERVICE, account)
        .map_err(|e| format!("Gagal mengakses credential store OS: {e}"))?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("Gagal menyimpan API key ke credential store: {e}"))?;
    Ok(())
}

pub fn load_secret(account: &str) -> Result<Option<String>, String> {
    let entry = Entry::new(KEYRING_SERVICE, account)
        .map_err(|e| format!("Gagal mengakses credential store OS: {e}"))?;
    match entry.get_password() {
        Ok(val) if !val.trim().is_empty() => Ok(Some(val)),
        Ok(_) => Ok(None),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Gagal membaca API key dari credential store: {e}")),
    }
}

pub fn delete_secret(account: &str) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, account)
        .map_err(|e| format!("Gagal mengakses credential store OS: {e}"))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Gagal menghapus API key: {e}")),
    }
}

pub struct ActiveAiConfig {
    pub provider: String,
    pub model: String,
    pub api_key: Option<String>,
    pub ollama_url: String,
}

/// Loads and validates the active AI provider config from SQLite + OS keyring.
pub fn load_active_config(conn: &Connection) -> Result<ActiveAiConfig, String> {
    let provider = get_setting(conn, "ai_provider", "none");
    let acknowledged = get_setting(conn, "ai_privacy_acknowledged", "false") == "true";

    match provider.as_str() {
        "groq" => {
            if !acknowledged {
                return Err(
                    "Harap setujui peringatan privasi AI di Settings sebelum mengirim catatan ke Groq."
                        .to_string(),
                );
            }
            let model = get_setting(conn, "groq_model", "llama-3.3-70b-versatile");
            let api_key = load_secret("groq_api_key")?
                .ok_or_else(|| "API key Groq belum disimpan di Settings.".to_string())?;
            Ok(ActiveAiConfig {
                provider,
                model,
                api_key: Some(api_key),
                ollama_url: String::new(),
            })
        }
        "gemini" => {
            if !acknowledged {
                return Err(
                    "Harap setujui peringatan privasi AI (termasuk ketentuan pelatihan data Gemini Free Tier) di Settings."
                        .to_string(),
                );
            }
            let model = get_setting(conn, "gemini_model", "gemini-2.5-flash");
            let api_key = load_secret("gemini_api_key")?
                .ok_or_else(|| "API key Gemini belum disimpan di Settings.".to_string())?;
            Ok(ActiveAiConfig {
                provider,
                model,
                api_key: Some(api_key),
                ollama_url: String::new(),
            })
        }
        "ollama" => {
            let model = get_setting(conn, "ollama_model", "qwen2.5:3b");
            let ollama_url = get_setting(conn, "ollama_url", "http://localhost:11434");
            Ok(ActiveAiConfig {
                provider,
                model,
                api_key: None,
                ollama_url,
            })
        }
        _ => Err(
            "AI provider belum diaktifkan. Pilih Groq, Gemini, atau Ollama di tab Settings."
                .to_string(),
        ),
    }
}

pub async fn complete_with_config(
    cfg: &ActiveAiConfig,
    system_prompt: &str,
    user_prompt: &str,
    temperature: f32,
) -> Result<String, String> {
    match cfg.provider.as_str() {
        "groq" => {
            let key = cfg.api_key.as_deref().unwrap_or("");
            groq::complete(key, &cfg.model, system_prompt, user_prompt).await
        }
        "gemini" => {
            let key = cfg.api_key.as_deref().unwrap_or("");
            gemini::complete(key, &cfg.model, system_prompt, user_prompt, temperature).await
        }
        "ollama" => {
            ollama::complete(&cfg.ollama_url, &cfg.model, system_prompt, user_prompt, temperature)
                .await
        }
        _ => Err("Provider AI tidak dikenal.".to_string()),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedActionItem {
    pub task: String,
    #[serde(default = "default_unknown")]
    pub pic: String,
    #[serde(default = "default_unknown")]
    pub deadline: String,
}

fn default_unknown() -> String {
    "tidak disebut".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtractedMeetingPayload {
    pub tldr: String,
    #[serde(default)]
    pub decisions: Vec<String>,
    #[serde(default)]
    pub action_items: Vec<ExtractedActionItem>,
    #[serde(default)]
    pub follow_up_draft: String,
}

fn strip_markdown_fences(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(start) = trimmed.find('{') {
        if let Some(end) = trimmed.rfind('}') {
            if end >= start {
                return trimmed[start..=end].to_string();
            }
        }
    }
    trimmed.to_string()
}

pub fn parse_and_normalize_meeting_json(raw: &str) -> Result<ExtractedMeetingPayload, String> {
    let cleaned = strip_markdown_fences(raw);
    let mut parsed: ExtractedMeetingPayload = serde_json::from_str(&cleaned)
        .map_err(|e| format!("JSON tidak valid: {e}"))?;

    parsed.tldr = parsed.tldr.trim().to_string();
    if parsed.tldr.is_empty() {
        return Err("Field 'tldr' kosong.".to_string());
    }
    parsed.decisions = parsed
        .decisions
        .into_iter()
        .map(|d| d.trim().to_string())
        .filter(|d| !d.is_empty())
        .collect();

    parsed.action_items = parsed
        .action_items
        .into_iter()
        .filter_map(|mut item| {
            item.task = item.task.trim().to_string();
            if item.task.is_empty() {
                return None;
            }
            let pic = item.pic.trim();
            item.pic = if pic.is_empty() || pic.eq_ignore_ascii_case("unknown") || pic == "-" {
                "tidak disebut".to_string()
            } else {
                pic.to_string()
            };
            let dl = item.deadline.trim();
            item.deadline = if dl.is_empty() || dl.eq_ignore_ascii_case("unknown") || dl == "-" {
                "tidak disebut".to_string()
            } else {
                dl.to_string()
            };
            Some(item)
        })
        .collect();

    parsed.follow_up_draft = parsed.follow_up_draft.trim().to_string();
    Ok(parsed)
}

/// Calls the active AI provider and validates/retries up to 2 times if small models emit malformed JSON.
pub async fn extract_meeting_with_retry(
    cfg: &ActiveAiConfig,
    title: &str,
    meeting_date: &str,
    raw_input: &str,
) -> Result<(ExtractedMeetingPayload, u8), String> {
    let sys = prompts::meeting_extractor_system_prompt();
    let user = prompts::build_meeting_user_prompt(title, meeting_date, raw_input);
    let mut last_output = complete_with_config(cfg, sys, &user, 0.2).await?;

    for attempt in 0..=2u8 {
        match parse_and_normalize_meeting_json(&last_output) {
            Ok(valid) => return Ok((valid, attempt)),
            Err(parse_err) if attempt < 2 => {
                let repair = prompts::build_json_repair_prompt(&last_output, &parse_err);
                last_output = complete_with_config(cfg, sys, &repair, 0.1).await?;
            }
            Err(parse_err) => {
                return Err(format!(
                    "Model AI gagal menghasilkan JSON terstruktur setelah 2x retry ({parse_err}). Gunakan mode Offline atau edit manual."
                ));
            }
        }
    }

    unreachable!()
}
