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
        return Err("API key cannot be empty.".to_string());
    }
    let entry = Entry::new(KEYRING_SERVICE, account)
        .map_err(|e| format!("Failed to access OS credential store: {e}"))?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("Failed to save API key to credential store: {e}"))?;
    Ok(())
}

pub fn load_secret(account: &str) -> Result<Option<String>, String> {
    let entry = Entry::new(KEYRING_SERVICE, account)
        .map_err(|e| format!("Failed to access OS credential store: {e}"))?;
    match entry.get_password() {
        Ok(val) if !val.trim().is_empty() => Ok(Some(val)),
        Ok(_) => Ok(None),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed to read API key from credential store: {e}")),
    }
}

pub fn delete_secret(account: &str) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, account)
        .map_err(|e| format!("Failed to access OS credential store: {e}"))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Failed to delete API key: {e}")),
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
                    "Please acknowledge the AI privacy notice in Settings before sending logs to Groq."
                        .to_string(),
                );
            }
            let model = get_setting(conn, "groq_model", "llama-3.3-70b-versatile");
            let api_key = load_secret("groq_api_key")?
                .ok_or_else(|| "Groq API key is not configured in Settings.".to_string())?;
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
                    "Please acknowledge the AI privacy notice (including Gemini Free Tier training terms) in Settings."
                        .to_string(),
                );
            }
            let model = get_setting(conn, "gemini_model", "gemini-2.5-flash");
            let api_key = load_secret("gemini_api_key")?
                .ok_or_else(|| "Gemini API key is not configured in Settings.".to_string())?;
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
            "AI provider is disabled. Enable Groq, Gemini, or Ollama in Settings."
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
        _ => Err("Unknown AI provider.".to_string()),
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
    "not mentioned".to_string()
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

fn normalize_unknown_field(val: &str) -> String {
    let trimmed = val.trim();
    if trimmed.is_empty()
        || trimmed.eq_ignore_ascii_case("unknown")
        || trimmed.eq_ignore_ascii_case("tidak disebut")
        || trimmed == "-"
        || trimmed.eq_ignore_ascii_case("n/a")
    {
        "not mentioned".to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn parse_and_normalize_meeting_json(raw: &str) -> Result<ExtractedMeetingPayload, String> {
    let cleaned = strip_markdown_fences(raw);
    let mut parsed: ExtractedMeetingPayload = serde_json::from_str(&cleaned)
        .map_err(|e| format!("Invalid JSON: {e}"))?;

    parsed.tldr = parsed.tldr.trim().to_string();
    if parsed.tldr.is_empty() {
        return Err("Field 'tldr' is empty.".to_string());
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
            item.pic = normalize_unknown_field(&item.pic);
            item.deadline = normalize_unknown_field(&item.deadline);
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
                    "Model failed to produce valid JSON after 2 retries ({parse_err}). Use Offline mode or edit manually."
                ));
            }
        }
    }

    unreachable!()
}
