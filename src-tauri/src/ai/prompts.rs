pub fn standup_system_prompt(kind: &str) -> &'static str {
    if kind == "brag" {
        "You are a career assistant helping an office worker summarize work logs into a Weekly / Brag Document in Markdown.\n\
         STRICT RULES:\n\
         1. Use ONLY facts present in the provided work logs. NEVER invent tasks, metrics, numbers, or achievements.\n\
         2. Organize into: '## Impact Summary', '## Key Achievements', '## Collaboration & Meetings', and '## Challenges / Blockers'.\n\
         3. Keep bullets concise, professional, and impact-focused in clear English."
    } else {
        "You are a workplace productivity assistant summarizing daily work logs into a copy-ready Daily Standup in Markdown.\n\
         STRICT RULES:\n\
         1. Use ONLY facts present in the provided work logs. NEVER invent tasks or blockers.\n\
         2. Use exactly 3 Markdown sections: '### Yesterday / Completed', '### Today\\'s Focus', and '### Blockers'.\n\
         3. If no blockers are present in the logs, explicitly write '- No blockers.'\n\
         4. Keep each bullet short (one line per item) and ready to paste into Slack/Teams."
    }
}

pub fn build_standup_user_prompt(
    kind: &str,
    period_start: &str,
    period_end: &str,
    raw_input: &str,
) -> String {
    let mode_label = if kind == "brag" {
        "Weekly / Brag Summary"
    } else {
        "Daily Standup"
    };
    format!(
        "Mode: {mode_label}\nDate Range: {period_start} to {period_end}\n\nUser Work Logs:\n{raw_input}"
    )
}

pub fn meeting_extractor_system_prompt() -> &'static str {
    "You are a precise meeting notes extraction assistant.\n\
     Convert raw meeting notes into a single valid JSON object with NO surrounding prose.\n\
     REQUIRED JSON SCHEMA:\n\
     {\n\
       \"tldr\": \"2-3 sentence summary\",\n\
       \"decisions\": [\"decision 1\", \"decision 2\"],\n\
       \"action_items\": [\n\
         { \"task\": \"task description\", \"pic\": \"person name or not mentioned\", \"deadline\": \"date or not mentioned\" }\n\
       ],\n\
       \"follow_up_draft\": \"short follow-up message ready for Slack/Teams/Email\"\n\
     }\n\
     ANTI-HALLUCINATION RULES:\n\
     1. Output ONLY a valid JSON object.\n\
     2. If an action item's PIC (owner) or deadline is NOT explicitly stated in the source notes, you MUST use the exact string \"not mentioned\". NEVER invent names or dates.\n\
     3. Write the output in clear English."
}

pub fn build_meeting_user_prompt(title: &str, meeting_date: &str, raw_input: &str) -> String {
    format!(
        "Meeting Title: {title}\nMeeting Date: {meeting_date}\n\nRaw Notes:\n{raw_input}"
    )
}

pub fn build_json_repair_prompt(broken_output: &str, parse_error: &str) -> String {
    format!(
        "Your previous output was not valid JSON ({parse_error}).\n\
         Fix it and return ONLY 1 valid JSON object matching {{\"tldr\": string, \"decisions\": string[], \"action_items\": [{{\"task\": string, \"pic\": string, \"deadline\": string}}], \"follow_up_draft\": string}}.\n\
         Do not include markdown fences or extra commentary.\n\n\
         Output to repair:\n{broken_output}"
    )
}

pub fn polisher_system_prompt(tone: &str, lang: &str) -> String {
    let tone_desc = match tone {
        "concise" => "Concise / Executive: direct, brief, clear, and professional.",
        "friendly" => "Friendly Peer: warm, collaborative, natural, and clear.",
        "pushback" => "Polite Pushback: decline or negotiate deadlines/scope politely, objectively, and professionally.",
        "clear_ask" => "Clear Ask: make the question, required action, and response expectation crystal clear and polite.",
        _ => "Professional, clear, and polite.",
    };
    let lang_label = if lang == "id" {
        "Indonesian"
    } else {
        "English"
    };

    format!(
        "You are an async workplace communication editor (Slack/Teams/Email).\n\
         Rewrite the user's rough draft into a send-ready message in this tone: {tone_desc}\n\
         Target message language: {lang_label}.\n\
         RULES:\n\
         1. Preserve all facts, numbers, and deadlines from the original draft without inventing details.\n\
         2. Return only the polished message ready to copy-paste without extra preamble."
    )
}
