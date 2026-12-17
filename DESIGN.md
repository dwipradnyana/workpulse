# Design Document — WorkPulse (Tauri v2 Windows Desktop App)

Dokumen ini merancang **UI/UX** dan **Arsitektur Teknis** untuk **WorkPulse** berdasarkan [PRD.md](./PRD.md), menggunakan **Tauri v2 (Rust backend + React/TypeScript + Tailwind CSS)**.

---

## 1. Prinsip Desain UI/UX

1. **Keyboard-First & < 3 Detik Capture:** Mengikuti pola Spotlight/Raycast—tekan `Ctrl+Alt+Space` (dapat diubah), ketik log, tekan `Enter`, jendela langsung hilang.
2. **Tenang & Tidak Mengganggu (*Calm UI*):** Mengadopsi estetika **Windows 11 Fluent / Mica** (kontras lembut, sudut membulat `8px–12px`, tipografi bersih, tanpa warna neon yang melelahkan mata saat dipakai seharian).
3. **Adaptive Dark & Light Mode:** Mengikuti tema Windows secara otomatis (default *Dark Mode* untuk kenyamanan kerja jangka panjang, bisa di-override di Settings).
4. **Satu Layar = Satu Tujuan Jelas:** Tidak ada menu bertingkat yang rumit; navigasi utama hanya 4 tab di *sidebar* ramping.

---

## 2. Arsitektur Jendela (Multi-Window Tauri v2)

Aplikasi memiliki **2 jendela** dan **1 System Tray Menu**:

1. **`quick-capture` (Floating Command Bar)**
   * **Ukuran:** `620 x 76 px` (bisa melebar ke ~`180 px` jika muncul autocomplete tag atau preview *priority* terkait).
   * **Sifat:** *Frameless*, transparan/rounded, `alwaysOnTop: true`, `skipTaskbar: true`, `decorations: false`.
   * **Trigger:** Global shortcut default `Ctrl+Alt+Space` (dipilih untuk mengurangi bentrok dengan Word/VS Code/IME; atau klik kanan Tray -> *Quick Log*). Jika registrasi hotkey gagal karena bentrok, tampilkan Toast Notification + banner peringatan di Settings.
   * **Perilaku:** Fokus otomatis ke input teks; `Enter` menyimpan log & menyembunyikan jendela; `Esc` menutup tanpa menyimpan.
2. **`main` (Workday Cockpit)**
   * **Ukuran:** `940 x 640 px` (min `780 x 520 px`).
   * **Sifat:** Jendela utama; saat tombol Close (`X`) ditekan, jendela WebView2 **ditutup/dihancurkan** sementara proses Rust tetap hidup di **System Tray** (`RunEvent::ExitRequested` -> `prevent_exit()` saat user tidak memilih *Quit*), sehingga RAM tray-idle tetap **< 30 MB** total termasuk `msedgewebview2.exe`. Jendela dibuat ulang instan saat dibuka dari tray.
3. **System Tray Menu (Native Windows Tray)**
   * Menampilkan status singkat di tooltip/menu atas: mis. `WorkPulse — Focus: 32:14 left` atau `WorkPulse — Idle`.
   * Aksi cepat:
     * `Open Workday Cockpit`
     * `Quick Log (Ctrl+Alt+Space)`
     * `Start / Pause Focus (45m)`
     * `Start Shutdown Ritual`
     * `Quit WorkPulse` (menutup aplikasi sepenuhnya)

---

## 3. Desain Layar & Komponen Utama

### A. Floating Quick-Capture (`Ctrl+Alt+Space`)
```text
+----------------------------------------------------------------------+
|  ⚡  [ Selesai fix bug timeout di auth service #win #task        ] ↵  |
|      Link to priority: [1. Finalisasi Auth API v]   Tags: #win #bug  |
+----------------------------------------------------------------------+
```
* Ketik `#` untuk autocomplete tag (`#win`, `#task`, `#blocker`, `#meeting`, `#note`).
* Opsional ketik `@` atau pilih dropdown untuk mengaitkan log ke salah satu *Today's Top Priority*.

### B. Main Cockpit — Tab 1: `Today` (Beranda Kerja)
Layout 2 kolom yang seimbang:
* **Top Bar:** Tanggal hari ini, salam singkat, **Focus Timer Pill** (`▶ Focus 45:00` / `⏸ 31:45 — "Finalisasi Auth API"`), dan tombol cepat `+ Quick Log`.
* **Kolom Kiri (40%): Today's Top Priorities (Maks. 3) + Parking Lot**
  * 3 slot kartu prioritas dengan checkbox, tombol `▶ Focus` untuk langsung menjalankan timer pada tugas tersebut, dan tombol `Park` untuk memindahkan ke besok.
  * Di bawahnya (collapsible): **From Yesterday's Parking Lot** dengan tombol 1-klik `Promote to Today`.
* **Kolom Kanan (60%): Today's Work Log**
  * Input inline cepat di bagian atas (selain shortcut global) + filter tag (`All`, `#win`, `#blocker`, `#meeting`).
  * Daftar log kronologis terbaru di atas dengan badge tag berwarna lembut, timestamp (`10:42`), dan aksi edit/hapus cepat.

### C. Main Cockpit — Tab 2: `AI Assistant`
Satu ruang kerja dengan indikator status provider AI aktif di pojok kanan (mis. `● Groq Free` atau `● Gemini Free (Peringatan Privasi)`):
1. **Standup & Brag (Phase 2 — MVP Inti):**
   * Pilih rentang: `Daily Standup (Kemarin & Hari Ini)` atau `Weekly / Custom Range Brag Doc`.
   * Panel kiri: log yang terambil otomatis (bisa dicentang/uncheck + preview teks sebelum dikirim). Panel kanan: **editor Markdown yang bisa diedit** + tombol `Simpan ke Riwayat`, `Copy Markdown`, dan `Export .md`.
2. **Meeting Extractor (Phase 3 — v1.1):**
   * Input *textarea* besar untuk *paste* catatan rapat mentah + judul + **`meeting_date`**.
   * Output terstruktur & editable: **TL;DR**, **Decisions Made**, **Action Items Table** (`Task | PIC | Deadline | [Promote to Priority]` — default `"tidak disebut"` jika tidak ada di catatan), dan **Follow-up Draft**.
3. **Message Polisher (Phase 3 — v1.1):**
   * Input draf pesan kasar + pemilih nada: `Concise / Exec`, `Friendly Peer`, `Polite Pushback`, `Clear Ask` + pemilih bahasa (`ID` / `EN`).
   * Output editable siap salin dengan 1 klik.

### D. Main Cockpit — Tab 3: `History & Search`
* Search bar **SQLite FTS5** full-text (mencari cepat di `work_logs`, `meeting_notes`, dan `standup_brag_docs`).
* Filter berdasarkan tanggal (`workday_date`) dan tag.
* Tombol `Export Archive (.md)` per minggu/bulan.

### E. Main Cockpit — Tab 4: `Settings`
* **General & Workday:** Jam mulai & jam pulang kerja, **Workday Cutoff Hour** (default `04:00` agar lembur lewat tengah malam tetap masuk hari kerja berjalan), jadwal notifikasi *Shutdown Ritual* (mis. `17:30`, Senin–Jumat + mode Cuti/Libur), autostart user-level.
* **Shortcut:** Kustomisasi global hotkey (default `Ctrl+Alt+Space`, dengan indikator konflik & preset alternatif).
* **Focus & Wellness:** Durasi fokus (default `45m`), durasi istirahat (`10m`), threshold idle Windows (`5m`), toggle opsional pengingat minum air & *20-20-20 eye rest* (mati secara default di MVP).
* **AI Provider (Gratis) & Privasi:**
  * Phase 2 mulai dengan **1 provider cloud gratis** (Groq Free API atau Google Gemini Free API); Phase 3 menambah provider kedua & **Ollama lokal** (opt-in untuk perangkat RAM ≥ 16 GB).
  * **Banner Peringatan Privasi Wajib:** Menjelaskan risiko pengiriman data kerja sensitif ke *free tier* cloud (terutama Gemini Free Tier yang mengizinkan tinjauan manusia & pemakaian data untuk pengembangan produk) dan mewajibkan konfirmasi sebelum aktivasi.
  * API Key disimpan di Windows Credential Manager + tombol **`Test Connection`**.
* **Data & Backup:** Tombol **`Backup Database (.db)`** dan **`Restore from Backup`**.
* **Obsidian Vault Sync (Phase 4 — v1.1):**
  * Toggle *Enable Auto-Sync*, pemilih folder **Vault Path**, nama subfolder terkelola (default: `WorkPulse`), serta tombol **`Sync All Now`**.

### F. Shutdown Ritual & Recovery (Phase 4 — v1.1)
* **Shutdown Ritual (17:30):** Rekap hari ini -> pindahkan prioritas belum selesai ke *Tomorrow's Parking Lot* -> catat 1 *Small Win*. Tersedia tombol cepat **"Skip / Sedang Cuti"**.
* **Morning Carry-Over:** Jika kemarin tidak sempat menjalankan Shutdown Ritual (misal laptop mati sebelum 17:30), saat Cockpit dibuka keesokan pagi muncul prompt ringan untuk mengurus prioritas yang tersisa.
* **Focus Recovery Prompt:** Jika laptop *sleep*/*lock* atau app restart di tengah sesi fokus, saat dibuka lagi muncul dialog pemulihan (*Lanjutkan sisa waktu* / *Tandai selesai* / *Batalkan*).

---

## 4. Sistem Visual & Tipografi

* **Font UI:** `Segoe UI Variable` / `Inter` (fallback system-ui agar menyatu dengan Windows 11).
* **Font Monospace:** `Cascadia Code` / `JetBrains Mono` (untuk timer countdown, shortcut badge, dan blok Markdown).
* **Palet Warna (Semantic Tokens — Dark Default):**
  * Background Utama: `#0F1115`
  * Surface / Card: `#171A21` (border halus `#252A34`)
  * Primary Accent (Focus / CTA): `#3B82F6` (Blue-500 yang tenang)
  * Success (`#win` / Done): `#10B981`
  * Warning (`#blocker` / Break nudge): `#F59E0B`
  * Info (`#meeting`): `#8B5CF6`
  * Text Primary / Muted: `#F3F4F6` / `#9CA3AF`

---

## 5. Struktur Direktori Proyek (Tauri v2)

```text
workpulse/
├── package.json
├── vite.config.ts
├── tsconfig.json
├── index.html
├── src/                          # Frontend (React + TypeScript + Tailwind)
│   ├── main.tsx
│   ├── App.tsx                   # Router window: 'main' vs 'quick-capture'
│   ├── windows/
│   │   ├── MainCockpit.tsx
│   │   └── QuickCapture.tsx
│   ├── features/
│   │   ├── today/                # Priorities, Parking Lot, Inline Work Log
│   │   ├── focus/                # Focus Timer Pill, Wellness Nudges UI
│   │   ├── ai/                   # Standup, Meeting Extractor, Polisher
│   │   ├── history/              # Search & Markdown Export
│   │   ├── shutdown/             # 2-minute Shutdown Ritual Modal
│   │   └── settings/             # Workday, Hotkeys, AI Provider Settings
│   ├── lib/
│   │   ├── tauri.ts              # Typed wrapper untuk invoke() & listen()
│   │   └── types.ts              # Shared TypeScript interfaces
│   └── components/               # Reusable UI primitives
└── src-tauri/                    # Backend (Rust)
    ├── Cargo.toml
    ├── tauri.conf.json           # Multi-window, tray, permissions
    ├── capabilities/
    │   └── default.json          # Tauri v2 ACL capabilities
    └── src/
        ├── main.rs
        ├── lib.rs                # App setup, state management, tray & hotkeys
        ├── commands/             # Tauri IPC handlers
        │   ├── mod.rs
        │   ├── logs.rs
        │   ├── priorities.rs
        │   ├── focus.rs
        │   ├── ai.rs
        │   ├── shutdown.rs
        │   └── settings.rs
        ├── db/
        │   ├── mod.rs            # SQLite connection pool + migrations
        │   └── schema.sql
        ├── ai/
        │   ├── mod.rs            # AIProvider trait + router
        │   ├── ollama.rs         # Local Ollama HTTP client
        │   ├── gemini.rs         # Gemini Free API client
        │   ├── groq.rs           # Groq Free API client
        │   └── prompts.rs        # Prompt templates + JSON schema guards
        ├── focus/
        │   ├── mod.rs            # Background timer loop & event emitter
        │   └── idle_win.rs       # Win32 GetLastInputInfo idle detector
        ├── obsidian/
        │   ├── mod.rs            # Debounced sync coordinator (SQLite -> Vault)
        │   ├── formatter.rs      # Markdown + YAML frontmatter generator
        │   └── writer.rs         # Atomic file writer (temp file -> rename)
        └── tray.rs               # System tray menu & status updates
```

---

## 6. Kontrak IPC (Rust <-> React)

### A. Commands (`invoke`)
* **Priorities:** `list_priorities(date)`, `create_priority(title, date)`, `toggle_priority(id)`, `park_priority(id, next_date)`, `promote_parked_priority(id, today_date)`
* **Work Logs:** `list_logs(filter)`, `create_log(content, tags, priority_id)`, `update_log(id, content, tags)`, `delete_log(id)`, `search_all(query)`
* **Focus & Wellness:** `start_focus(priority_id, minutes)`, `pause_focus()`, `resume_focus()`, `stop_focus(completed)`, `get_focus_state()`
* **AI Assistant:** `generate_standup(mode, log_ids)`, `save_standup_brag(kind, title, period_start, period_end, content_md, source_log_ids)`, `extract_meeting_notes(title, meeting_date, raw_text)`, `polish_message(draft, tone, lang)`, `promote_action_item(action_item_id)`, `test_ai_connection()`
* **Focus Recovery & Backup:** `recover_interrupted_focus(session_id, action)`, `export_db_backup(dest_path)`, `restore_db_backup(src_path)`
* **Shutdown & Export:** `get_shutdown_summary(date)`, `complete_shutdown(date, small_win, reflection, park_ids)`, `skip_shutdown(date)`, `export_markdown(start_date, end_date)`
* **Settings & Window:** `get_settings()`, `update_settings(patch)`, `save_ai_api_key(provider, key)`, `update_hotkey(shortcut)`, `hide_quick_capture()`
* **Obsidian Sync:** `pick_obsidian_vault()`, `sync_obsidian_date(date)`, `sync_obsidian_all()`, `resolve_obsidian_conflict(file_path, strategy)`

### B. Events (Rust -> Frontend `listen`)
* `focus:tick` -> `{ remaining_seconds, status, priority_title }`
* `focus:completed` -> `{ session_id, planned_minutes }`
* `wellness:nudge` -> `{ kind: "water" | "eye_rest" | "idle_reset" }`
* `shutdown:prompt` -> `{ date }` (dipicu saat jam pulang)
* `data:changed` -> `{ scope: "logs" | "priorities" }` (sinkronisasi instan antara `quick-capture` dan `main`)

---

## 7. Strategi Reliabilitas AI (Model Kecil & Anti-Halusinasi)

Agar output stabil baik di Cloud API maupun model lokal 3B–4B:
1. **Structured JSON + Schema Validation + Retry:** Untuk *Meeting Extractor*, output divalidasi terhadap skema JSON ketat (`tldr`, `decisions`, `action_items`, `follow_up`). Jika parsing gagal, Rust melakukan *JSON repair* (strip fence ` ```json `) lalu maksimal 2x retry dengan *repair prompt*.
2. **Aturan Anti-Halusinasi:** Prompt secara eksplisit melarang model mengarang nama atau tanggal—jika PIC atau deadline tidak disebut di catatan sumber, wajib diisi `"tidak disebut"`.
3. **Editable Output:** Semua hasil AI dapat langsung diedit pengguna di UI sebelum disimpan ke SQLite.
4. **Temperature Rendah (`0.2 – 0.3`):** Untuk menjaga hasil ringkasan tetap faktual.
5. **Timeout & Cancellation:** Timeout HTTP 30 detik untuk cloud, 60 detik untuk Ollama lokal.

---

## 8. Arsitektur Obsidian Vault Sync (Dedicated Folder — Phase 4 / v1.1)

WorkPulse menggunakan pendekatan **One-Way Markdown Mirror** (*SQLite -> `<Vault>/<Subfolder>/`*) dengan pengaman konflik agar edit manual tidak tertimpa:

### A. Struktur Folder Terkelola
```text
<ObsidianVault>/
└── WorkPulse/
    ├── Daily/
    │   └── 2026-12-16.md
    ├── Meetings/
    │   └── 2026-12-16 - Weekly Backend Sync.md
    └── Brag/
        └── 2026-W51 - Weekly Summary.md
```

### B. Format Markdown `Daily/YYYY-MM-DD.md`
```markdown
---
date: 2026-12-16
source: workpulse
tags: [workpulse, daily-log]
---

# Workday — 2026-12-16

## Top Priorities
- [x] Review PR payment gateway
- [ ] Finalisasi Auth API

## Work Log
- `09:40` — Nunggu akses staging DB dari tim infra #blocker
- `14:15` — Refactor token refresh selesai, unit test hijau semua #win

## Shutdown Review
- **Small Win:** Auth refresh token rampung sesuai target.
```

### C. Keandalan Penulisan File & Anti-Konflik
1. **Hash-Based Conflict Detection:** Setiap kali Rust menulis file `.md`, hash SHA-256 kontennya disimpan ke tabel `obsidian_sync_state`. Sebelum menulis ulang file yang sama, Rust menghitung hash file yang ada di disk. Jika hash berbeda (artinya pengguna mengedit file tersebut manual di Obsidian), penulisan dihentikan dan UI menampilkan peringatan dengan opsi *Keep Obsidian Edit*, *Overwrite*, atau *Save as `.conflict.md`*.
2. **Windows Filename Sanitization:** Judul meeting/brag disanitasi dari karakter terlarang Windows (`\ / : * ? " < > |`), titik/spasi di akhir, serta nama reserved (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`), lalu dibatasi panjangnya (maks. 80 karakter).
3. **Debounced Atomic Write (~500ms):** Menulis ke file sementara (`.tmp`) di direktori target lalu me-*rename* ke file tujuan.
4. **Path Guard:** Rust memvalidasi bahwa semua target tulis berada di dalam subfolder `WorkPulse/` yang dikonfigurasi.
