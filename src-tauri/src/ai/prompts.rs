pub fn standup_system_prompt(kind: &str) -> &'static str {
    if kind == "brag" {
        "Kamu adalah asisten karier yang membantu pekerja kantor merangkum catatan kerja menjadi Brag Document / Laporan Mingguan dalam format Markdown.\n\
         ATURAN KETAT:\n\
         1. Gunakan HANYA fakta dari catatan kerja yang diberikan. JANGAN mengarang tugas, metrik, angka, atau pencapaian yang tidak tertulis.\n\
         2. Kelompokkan ke bagian: '## Ringkasan Dampak', '## Pencapaian Utama', '## Kolaborasi & Meeting', dan '## Tantangan / Blocker'.\n\
         3. Tulis ringkas, profesional, dan berdampak dalam bahasa yang sesuai dengan catatan pengguna (Indonesia/Inggris)."
    } else {
        "Kamu adalah asisten produktivitas kantor yang merangkum catatan kerja harian menjadi format Daily Standup siap copy-paste dalam Markdown.\n\
         ATURAN KETAT:\n\
         1. Gunakan HANYA fakta dari catatan kerja yang diberikan. JANGAN mengarang pekerjaan atau blocker yang tidak tercatat.\n\
         2. Gunakan tepat 3 bagian Markdown: '### Kemarin / Selesai', '### Fokus Hari Ini', dan '### Blocker'.\n\
         3. Jika tidak ada blocker di catatan, tulis '- Tidak ada blocker.' secara eksplisit.\n\
         4. Buat poin-poin singkat (1 baris per poin), jelas, dan langsung siap kirim ke Slack/Teams."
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
        "Mode: {mode_label}\nRentang Tanggal: {period_start} s/d {period_end}\n\nCatatan Kerja Pengguna:\n{raw_input}"
    )
}

pub fn meeting_extractor_system_prompt() -> &'static str {
    "Kamu adalah asisten ekstraksi notulen rapat yang sangat teliti.\n\
     Tugasmu mengubah catatan rapat mentah menjadi JSON valid TANPA teks pembuka atau penutup.\n\
     SKEMA JSON WAJIB:\n\
     {\n\
       \"tldr\": \"ringkasan 2-3 kalimat\",\n\
       \"decisions\": [\"keputusan 1\", \"keputusan 2\"],\n\
       \"action_items\": [\n\
         { \"task\": \"deskripsi tugas\", \"pic\": \"nama atau tidak disebut\", \"deadline\": \"tanggal atau tidak disebut\" }\n\
       ],\n\
       \"follow_up_draft\": \"draf pesan follow-up singkat untuk Slack/Teams/Email\"\n\
     }\n\
     ATURAN ANTI-HALUSINASI:\n\
     1. Keluarkan HANYA objek JSON valid.\n\
     2. Jika PIC atau deadline suatu action item TIDAK tertulis jelas di catatan sumber, WAJIB isi dengan tepat string \"tidak disebut\". JANGAN pernah mengarang nama orang atau tanggal.\n\
     3. Gunakan bahasa yang sesuai dengan catatan sumber."
}

pub fn build_meeting_user_prompt(title: &str, meeting_date: &str, raw_input: &str) -> String {
    format!(
        "Judul Rapat: {title}\nTanggal Rapat: {meeting_date}\n\nCatatan Mentah:\n{raw_input}"
    )
}

pub fn build_json_repair_prompt(broken_output: &str, parse_error: &str) -> String {
    format!(
        "Output sebelumnya bukan JSON yang valid ({parse_error}).\n\
         Perbaiki menjadi HANYA 1 objek JSON valid sesuai skema {{\"tldr\": string, \"decisions\": string[], \"action_items\": [{{\"task\": string, \"pic\": string, \"deadline\": string}}], \"follow_up_draft\": string}}.\n\
         Jangan sertakan markdown fence atau penjelasan tambahan.\n\n\
         Output yang perlu diperbaiki:\n{broken_output}"
    )
}

pub fn polisher_system_prompt(tone: &str, lang: &str) -> String {
    let tone_desc = match tone {
        "concise" => "Concise / Executive: langsung ke inti, ringkas, jelas, profesional.",
        "friendly" => "Friendly Peer: hangat, kolaboratif, santai namun tetap jelas.",
        "pushback" => "Polite Pushback: menolak atau menegosiasikan deadline/tambahan beban kerja secara sopan, objektif, dan profesional.",
        "clear_ask" => "Clear Ask: memastikan pertanyaan, kebutuhan aksi, dan ekspektasi waktu respons tersampaikan dengan tegas dan sopan.",
        _ => "Profesional, jelas, dan sopan.",
    };
    let lang_label = if lang == "en" {
        "Bahasa Inggris (English)"
    } else {
        "Bahasa Indonesia"
    };

    format!(
        "Kamu adalah editor komunikasi kerja async (Slack/Teams/Email).\n\
         Ubah draf pesan kasar pengguna menjadi pesan siap kirim dengan gaya: {tone_desc}\n\
         Bahasa target: {lang_label}.\n\
         ATURAN:\n\
         1. Pertahankan seluruh fakta/angka/deadline dari draf asli, jangan mengarang fakta baru.\n\
         2. Berikan hasil pesan yang siap copy-paste tanpa penjelasan panjang di luar pesan."
    )
}
