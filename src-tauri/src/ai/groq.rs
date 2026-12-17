use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::time::Duration;

const GROQ_CHAT_URL: &str = "https://api.groq.com/openai/v1/chat/completions";

#[derive(Serialize)]
struct GroqMessage<'a> {
    role: &'a str,
    content: &'a str,
}

#[derive(Serialize)]
struct GroqRequest<'a> {
    model: &'a str,
    messages: Vec<GroqMessage<'a>>,
    temperature: f32,
    max_tokens: u32,
}

#[derive(Deserialize)]
struct GroqResponse {
    choices: Vec<GroqChoice>,
}

#[derive(Deserialize)]
struct GroqChoice {
    message: GroqChoiceMessage,
}

#[derive(Deserialize)]
struct GroqChoiceMessage {
    content: String,
}

#[derive(Deserialize)]
struct GroqErrorEnvelope {
    error: Option<GroqErrorDetail>,
}

#[derive(Deserialize)]
struct GroqErrorDetail {
    message: Option<String>,
}

fn build_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| format!("Gagal menginisialisasi HTTP client: {e}"))
}

pub async fn complete(
    api_key: &str,
    model: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    let client = build_client()?;
    let payload = GroqRequest {
        model,
        messages: vec![
            GroqMessage {
                role: "system",
                content: system_prompt,
            },
            GroqMessage {
                role: "user",
                content: user_prompt,
            },
        ],
        temperature: 0.2,
        max_tokens: 1024,
    };

    let resp = client
        .post(GROQ_CHAT_URL)
        .bearer_auth(api_key.trim())
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Koneksi ke Groq API gagal: {e}"))?;

    let status = resp.status();
    let body_text = resp
        .text()
        .await
        .map_err(|e| format!("Gagal membaca respons Groq API: {e}"))?;

    if !status.is_success() {
        let detail = serde_json::from_str::<GroqErrorEnvelope>(&body_text)
            .ok()
            .and_then(|e| e.error)
            .and_then(|d| d.message)
            .unwrap_or_else(|| format!("HTTP {status}"));
        return Err(format!("Groq API error ({status}): {detail}"));
    }

    let parsed: GroqResponse = serde_json::from_str(&body_text)
        .map_err(|e| format!("Format respons Groq tidak sesuai ekspektasi: {e}"))?;

    parsed
        .choices
        .into_iter()
        .next()
        .map(|c| c.message.content.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Groq API mengembalikan respons kosong.".to_string())
}

pub async fn test_connection(api_key: &str, model: &str) -> Result<String, String> {
    let reply = complete(
        api_key,
        model,
        "Reply with exactly: OK",
        "Health check ping.",
    )
    .await?;
    Ok(format!("Terhubung ke Groq ({model}) — respons: {reply}"))
}
