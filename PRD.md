# Product Requirements Document (PRD) — WorkPulse (Working Title)

**Platform:** Windows Desktop App (Windows 10 / 11)  
**Target User:** Pekerja kantor (WFO, Hybrid, maupun WFH) — *single-player, local-first*  
**Status:** Revised Draft v1.1 (Pasca Review Teknis & Scope)  

---

## 1. Latar Belakang & Masalah

Pekerja kantor sehari-hari sering menghadapi *friction* kecil yang menumpuk dan menguras energi mental:
1. **Lupa progres harian:** Saat *daily standup*, laporan mingguan, atau *performance review*, sering lupa apa saja yang sudah dikerjakan padahal seharian penuh sibuk.
2. **Catatan meeting berantakan:** Notulen mentah menumpuk tanpa kejelasan keputusan (*decisions*) dan tindak lanjut (*action items*).
3. **Beban komunikasi async:** Habis waktu memikirkan nada kalimat yang tepat untuk chat/email ke atasan, rekan kerja, atau klien.
4. **Ritme kerja tidak sehat & susah *switch off*:** Duduk berjam-jam tanpa istirahat, atau pikiran kerjaan masih terbawa setelah jam pulang.

**Solusi:** Satu aplikasi desktop Windows ringan yang *standby* di **System Tray**, dipanggil cepat lewat *global shortcut*, menyimpan data secara lokal (*local-first*), dan dibantu AI gratis secara opsional.

---

## 2. Arsitektur Desktop & Realitas Performa (Tauri v2)

| Lapisan | Teknologi | Catatan Arsitektur & Batasan |
| :--- | :--- | :--- |
| **Desktop Framework** | **Tauri v2** (Rust + WebView2) | Ukuran installer kecil (~5–15 MB). **Penting:** Proses `msedgewebview2.exe` sendiri umumnya memakai ~60–120 MB RAM saat jendela dibuka. |
| **Strategi RAM Tray-Idle** | **Destroy WebView saat Minimize** | Saat jendela `main` ditutup/masuk tray, jendela WebView dihancurkan (*closed* tanpa mematikan aplikasi Rust) dan dibuat ulang hanya saat dibuka—sehingga di tray hanya proses Rust yang hidup (**target < 30 MB total**). |
| **Backend Core** | **Rust** | Mengelola *system tray*, *global hotkey*, timer latar belakang, Win32 *idle detection*, HTTP client AI, SQLite, dan tulis file Markdown. |
| **Frontend UI** | **React + TypeScript + Tailwind CSS** | Iterasi cepat untuk UI teks, tabel, dan *editable markdown preview*. |
| **Local Storage** | **SQLite + FTS5** (`rusqlite` bundled) | Menyimpan seluruh entitas dengan `schema_version`, *soft delete*, dan pencarian *full-text* FTS5. |
| **Secure Storage** | **Windows Credential Manager** | Menyimpan API key cloud secara aman via crate `keyring` (tidak *plaintext*). |

---

## 3. Arsitektur AI Gratis & Privasi Data (*Free-First AI Layer*)

Semua fitur AI berada di belakang trait `AIProvider` di Rust. Pilihan provider disesuaikan dengan **spek laptop kantor** dan **sensitivitas data**:

1. **Mode Cloud Gratis (BYOK — Rekomendasi Awal untuk Laptop Kantor RAM Terbatas):**
   * **Groq API (Free Tier)** atau **Google Gemini API (Free Tier via Google AI Studio)**.
   * **Peringatan Privasi Wajib (Onboarding & Settings):**
     * Ketentuan *unpaid/free tier* **Google Gemini API** (di luar EEA/UK/CH) mengizinkan Google memakai prompt & respons untuk pengembangan produk/pelatihan model serta tinjauan manusia (*human review*). **Pengguna wajib diperingatkan agar tidak mengirim data rahasia/sensitif kantor ke Gemini Free Tier.**
     * Untuk **Groq API**, ketentuan standar melarang pelatihan model dari data API pelanggan, namun tetap dapat ada logging operasional sementara—pengguna tetap diberi peringatan kepatuhan kebijakan kantor.
     * Disediakan langkah **Pratinjau / Edit Teks Sebelum Dikirim** agar pengguna bisa menghapus nama klien, token, atau detail sensitif secara manual.
2. **Mode Offline / Lokal — Ollama (`http://localhost:11434`) *(Opt-in di Rilis Lanjutan)*:**
   * Model 3B–4B (`qwen2.5:3b` / `llama3.2:3b`) tetap memakan **~2.5–4 GB RAM** saat aktif, sehingga **bukan rekomendasi default** untuk laptop kantor dengan RAM terbatas (direkomendasikan hanya jika RAM ≥ 16 GB atau privasi mewajibkan 100% offline).
3. **Standar Kualitas & Reliabilitas Output AI:**
   * **Strict Schema + Retry:** Output JSON (seperti *Meeting Extractor*) divalidasi skemanya dan di-retry otomatis (maks. 2x dengan *repair prompt*) jika model kecil gagal menghasilkan JSON valid.
   * **Human-in-the-Loop (Editable Before Save):** Semua output AI (Standup, Brag Doc, Meeting Summary, Message Polisher) tampil dalam editor yang bisa diedit pengguna sebelum disimpan ke database.
   * **Anti-Halusinasi:** Prompt mewajibkan pengisian `"tidak disebut"` untuk `pic` atau `deadline` yang tidak tercantum di catatan sumber.
4. **Graceful Non-AI Fallback:**
   * Seluruh pencatatan log, prioritas, timer, dan ekspor Markdown tetap berjalan 100% tanpa AI.

---

## 4. Lingkup Fitur & Acceptance Criteria

### A. Quick Capture & Daily Work Log *(MVP Inti — Phase 1)*
* **Floating Quick-Capture:** Default `Ctrl+Alt+Space` (atau `Ctrl+Shift+Space`, dapat dikustomisasi; dipilih `Ctrl+Alt+Space` untuk meminimalkan bentrok dengan Word/VS Code/IME).
  * **Conflict Handling:** Jika registrasi *global hotkey* gagal (dipakai aplikasi lain), sistem menampilkan Windows Toast Notification + banner peringatan di Cockpit untuk meminta pengguna memilih kombinasi lain.
* **Tagging & Link Priority:** Mendukung tag (`#win`, `#task`, `#blocker`, `#meeting`, `#note`) dan relasi opsional ke prioritas aktif.
* **Today's Top Priorities (Maks. 3):** Fokus harian + pencarian cepat berbasis **SQLite FTS5**.
* **Workday Cutoff (`04:00` default, dapat diatur):** Log lembur lewat tengah malam (misal pukul `00:30`) tetap terhitung sebagai hari kerja berjalan, bukan terpecah ke hari kalender baru.
* **Acceptance Criteria:**
  * Tekan hotkey -> ketik -> `Enter` -> log tersimpan di SQLite dalam `< 3 detik`.
  * Jika hotkey bentrok, aplikasi tidak crash dan langsung memandu ganti shortcut.

### B. Standup & Brag Doc Generator *(MVP Inti — Phase 2)*
* **1 AI Provider Awal:** Mulai dengan **1 provider dulu** (Groq Free Tier atau Gemini Free Tier + disclosure privasi) untuk merangkum log menjadi format **Yesterday / Today / Blockers** atau **Weekly / Brag Doc**.
* **Persistensi & Editabilitas:** Hasil generasi dapat diedit pengguna lalu disimpan permanen ke tabel `standup_brag_docs`.
* **Acceptance Criteria:**
  * Pengguna bisa memilih rentang tanggal/log, mereview/mengedit hasil AI, menyalin Markdown, dan menyimpannya ke riwayat.

### C. Focus Timer & Ketahanan State *(Phase 2, Micro-Habit Nudges Opsional di Phase 3)*
* **Persistent Timer State:** Menyimpan `started_at`, `accumulated_active_seconds`, dan `paused_at` di SQLite.
* **Edge Case Sleep / Lock / Restart:** Saat laptop bangun dari *sleep* atau aplikasi dibuka ulang di tengah sesi aktif, aplikasi mendeteksi jeda waktu dan menanyakan kepada pengguna: *Lanjutkan sisa waktu*, *Tandai selesai*, atau *Batalkan sesi* (tidak diam-diam hilang atau menghitung jam tidur sebagai waktu fokus).
* **Win32 Idle Detection:** Mendeteksi jeda idle OS agar timer tidak keliru berjalan saat pengguna meninggalkan meja.
* **Micro-Habit Nudges:** Pengingat minum & *20-20-20 eye rest* dipindahkan menjadi **fitur opsional di Phase 3** (mati secara default di MVP agar tidak terasa berisik).
* **Acceptance Criteria:**
  * Sesi fokus yang terpotong restart/sleep selalu bisa dipulihkan statusnya saat aplikasi dibuka kembali.

### D. Meeting Notes Extractor & Async Message Polisher *(v1.1 / Phase 3)*
* **Meeting Notes Extractor:** Input catatan mentah + `meeting_date` -> output editable: TL;DR, Decisions, Action Items (`Task | PIC | Deadline`, diisi `"tidak disebut"` jika tidak ada), dan Follow-up Draft.
* **Async Message Polisher:** Merapikan draf pesan kantor (ID/EN) dengan nada *Concise/Exec*, *Friendly Peer*, atau *Polite Pushback*.
* **Multi-Provider AI:** Menambah dukungan provider kedua + **Ollama lokal** (opt-in).
* **Acceptance Criteria:**
  * Output JSON malformed dari model kecil tetap tertangani lewat retry/fallback tanpa crash, dan user selalu bisa mengedit sebelum simpan.

### E. End-of-Day Shutdown Ritual & Morning Carry-Over *(v1.1 / Phase 4)*
* **Jadwal Fleksibel:** Pengingat pukul `17:30` pada hari kerja aktif, dengan opsi **Skip / Cuti / Hari Libur** agar tidak mengganggu di hari libur.
* **Missed Shutdown Recovery:** Jika laptop sudah dimatikan sebelum `17:30`, keesokan paginya saat Cockpit dibuka akan muncul prompt ringan **Morning Carry-Over** untuk memindahkan prioritas kemarin yang belum selesai ke hari ini atau *Parking Lot*.
* **Acceptance Criteria:**
  * Tidak ada pekerjaan kemarin yang "hilang" hanya karena pengguna menutup laptop sebelum jam pengingat.

### F. Obsidian Vault Sync — Dedicated Folder Mirror *(v1.1 / Phase 4)*
* **One-Way Mirror Terproteksi:** Sinkronisasi SQLite -> `<Vault>/WorkPulse/` (`Daily/`, `Meetings/`, `Brag/`).
* **Anti-Overwrite Guard:** Menyimpan *content hash* terakhir di tabel `obsidian_sync_state`. Sebelum menimpa file yang sudah ada, Rust memeriksa hash file di disk; jika terdeteksi perubahan manual oleh pengguna di Obsidian, penulisan dibatalkan dan aplikasi menampilkan peringatan (atau menyimpan salinan `.conflict.md`).
* **Sanitasi Nama File Windows:** Judul meeting/brag disanitasi dari karakter terlarang Windows (`\ / : * ? " < > |`), titik/spasi di akhir, serta nama reserved (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`).
* **Acceptance Criteria:**
  * Edit manual pengguna di file Obsidian tidak pernah tertimpa diam-diam; judul meeting berisi karakter seperti `API: Auth/v2?` tersimpan aman tanpa error OS.

---

## 5. Distribusi, Lingkungan Kantor & Keamanan Data

* **SmartScreen & Kebijakan Laptop Kantor:** Installer `.msi`/`.exe` tanpa *code signing* dapat memicu peringatan Windows SmartScreen atau diblokir oleh kebijakan IT kantor (AppLocker/Intune). Oleh karena itu, distribusi menyediakan **2 artefak**:
  1. **Portable `.zip`** (berisi `.exe` mandiri tanpa perlu hak admin/installer).
  2. **Installer `.msi` / `.exe`** untuk mesin pribadi.
* **Autostart:** Opsi *Launch on Windows Startup* berjalan di level user (Registry `HKCU\...\Run` / Startup folder) tanpa butuh hak administrator.
* **Auto-Update:** Tidak disertakan di v1.0 untuk menghindari download latar belakang yang sering diblokir proxy kantor (cek rilis manual atau opsional di v1.1+).
* **Backup & Restore Database:** Fitur built-in di Settings untuk *Export Backup* (`workpulse-backup-YYYYMMDD.db` / `.zip`) dan *Restore Backup* secara aman.

---

## 6. Non-Goals (Di Luar Lingkup)

* Sinkronisasi cloud / akun pengguna / fitur kolaborasi tim.
* Integrasi dua arah Google Calendar / Outlook / Slack / Jira OAuth.
* Perekaman audio & transkripsi rapat langsung.
* Aplikasi mobile.

---

## 7. Model Data (SQLite + FTS5 + Soft Delete + Migrasi)

Seluruh tabel utama memiliki `updated_at`, `deleted_at` (*soft delete* agar histori dan sync aman), serta pelacakan versi skema (`schema_migrations` / `PRAGMA user_version`):

```text
schema_migrations
  - version, applied_at

priorities
  - id, title, status (todo | done | parked), target_date, sort_order, created_at, updated_at, deleted_at

work_logs
  - id, content, tags (JSON), priority_id (nullable), workday_date, created_at, updated_at, deleted_at

work_logs_fts (FTS5)
  - content, tags (tersinkron otomatis via SQLite triggers)

focus_sessions
  - id, priority_id (nullable), planned_minutes, accumulated_active_seconds, status (running | paused | completed | interrupted), started_at, paused_at, ended_at, updated_at, deleted_at

standup_brag_docs
  - id, kind (standup | brag), title, period_start, period_end, content_md, source_log_ids (JSON), created_at, updated_at, deleted_at

meeting_notes
  - id, title, meeting_date, raw_input, tldr, decisions (JSON), follow_up_draft, created_at, updated_at, deleted_at

meeting_notes_fts (FTS5)
  - title, raw_input, tldr (tersinkron otomatis via SQLite triggers)

action_items
  - id, meeting_id, task, pic, deadline, is_mine, promoted_priority_id (nullable), done, updated_at, deleted_at

shutdown_reviews
  - id, review_date, small_win, reflection, created_at, updated_at, deleted_at

obsidian_sync_state
  - file_path (PK), entity_type, entity_key, last_hash, synced_at

app_settings
  - key, value (work_start, work_end, workday_cutoff_hour, shutdown_reminder_time, hotkey, focus_minutes, break_minutes, idle_threshold_minutes, water_reminder_enabled, eye_rest_enabled, ai_provider, ai_privacy_acknowledged, ollama_url, ollama_model, obsidian_sync_enabled, obsidian_vault_path, obsidian_subfolder)
```

---

## 8. Kriteria Keberhasilan (Teknis & Adopsi Pribadi)

### Teknis
* **Quick Capture:** Hotkey -> tersimpan ke SQLite **< 3 detik**.
* **RAM (diukur total semua proses termasuk `msedgewebview2.exe`):**
  * **Tray-Idle (WebView ditutup):** **< 30 MB** total.
  * **Cockpit Terbuka:** **< 150 MB** total pada Windows 11.
* **Reliabilitas:** 0 kehilangan data log atau sesi fokus saat laptop *sleep*, *lock*, atau restart.

### Adopsi & Manfaat Nyata
* **Konsistensi Pemakaian:** Aplikasi aktif digunakan minimal **4 hari kerja per minggu selama 4 minggu berturut-turut**.
* **Dampak Langsung:** Minimal **70% kebutuhan update standup / laporan mingguan** disusun dari log yang tersimpan di WorkPulse.

---

## 9. Roadmap Scope Terfokus

1. **Phase 0 — Pondasi & Skeleton App** *(Selesai)*
   * Tauri v2 + React + TS + Tailwind, SQLite lokal, System Tray, Toast Notification.
2. **Phase 1 — MVP Inti: Quick Capture, Priorities, Work Logs & FTS5**
   * Hotkey `Ctrl+Alt+Space` + deteksi bentrok & kustomisasi shortcut.
   * CRUD Top 3 Priorities, Work Logs dengan tag, *Workday Cutoff* (`04:00`), FTS5 Search, dan mekanisme destroy WebView saat minimize ke tray.
3. **Phase 2 — MVP Inti Lanjutan: Standup/Brag Generator (1 AI Provider) & Persistent Focus Timer**
   * 1 provider AI gratis (Groq atau Gemini + *Privacy Disclosure* & *Editable Output*), simpan ke `standup_brag_docs`.
   * Focus Timer persisten dengan pemulihan saat *sleep/lock/restart* + Win32 idle detection.
4. **Phase 3 — v1.1 AI Ekspansi & Wellness Opsional**
   * Meeting Notes Extractor (`meeting_date`, anti-halusinasi `"tidak disebut"`, retry JSON schema) & Async Message Polisher.
   * Provider AI kedua + Ollama lokal (opt-in untuk RAM ≥ 16 GB) & *Micro-habit nudges* (opsional).
5. **Phase 4 — v1.1 Shutdown Ritual, Obsidian Sync & Distribusi**
   * Shutdown Ritual (+ status Cuti/Libur & *Morning Carry-over*).
   * Obsidian Dedicated Folder Sync (*hash conflict guard* + sanitasi nama file Windows).
   * Backup/Restore DB, Autostart user-level, dan build **Portable `.zip`** + **Installer `.msi/.exe`**.
