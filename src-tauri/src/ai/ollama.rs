use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Serialize)]
struct OllamaMessage<'a> {
    role: &'a str,
    content: &'a str,
}

#[derive(Serialize)]
struct OllamaOptions {
    temperature: f32,
}

#[derive(Serialize)]
struct OllamaChatRequest<'a> {
    model: &'a str,
    messages: Vec<OllamaMessage<'a>>,
    stream: bool,
    options: OllamaOptions,
}

#[derive(Deserialize)]
struct OllamaChatResponse {
    message: Option<OllamaResponseMessage>,
    error: Option<String>,
}

#[derive(Deserialize)]
struct OllamaResponseMessage {
    content: String,
}

fn build_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))
}

pub async fn complete(
    base_url: &str,
    model: &str,
    system_prompt: &str,
    user_prompt: &str,
    temperature: f32,
) -> Result<String, String> {
    let client = build_client()?;
    let trimmed_base = base_url.trim().trim_end_matches('/');
    let url = format!("{trimmed_base}/api/chat");

    let payload = OllamaChatRequest {
        model,
        messages: vec![
            OllamaMessage {
                role: "system",
                content: system_prompt,
            },
            OllamaMessage {
                role: "user",
                content: user_prompt,
            },
        ],
        stream: false,
        options: OllamaOptions { temperature },
    };

    let resp = client
        .post(&url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| {
            format!(
                "Failed to connect to Ollama at {trimmed_base}. Make sure Ollama is running ({e})."
            )
        })?;

    let status = resp.status();
    let body_text = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read Ollama response: {e}"))?;

    let parsed: OllamaChatResponse = serde_json::from_str(&body_text)
        .map_err(|e| format!("Invalid Ollama response format: {e}"))?;

    if !status.is_success() {
        let msg = parsed.error.unwrap_or_else(|| format!("HTTP {status}"));
        return Err(format!("Ollama error ({status}): {msg}"));
    }

    if let Some(err) = parsed.error {
        return Err(format!("Ollama error: {err}"));
    }

    parsed
        .message
        .map(|m| m.content.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Ollama returned an empty response.".to_string())
}

pub async fn test_connection(base_url: &str, model: &str) -> Result<String, String> {
    let reply = complete(
        base_url,
        model,
        "Reply with exactly: OK",
        "Health check ping.",
        0.1,
    )
    .await?;
    Ok(format!("Connected to local Ollama ({model}) — response: {reply}"))
}
