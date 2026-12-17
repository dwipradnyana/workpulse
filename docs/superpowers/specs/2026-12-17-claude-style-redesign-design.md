# Redesign UI/UX WorkPulse — Gaya Claude

Tanggal: 2026-12-17 · Status: draft, menunggu persetujuan

## 1. Intent & alasan

Pemilik ingin **redesign total** tampilan dan pengalaman pakai WorkPulse (jendela utama + Quick Capture) supaya terasa seperti aplikasi Claude desktop: tenang, hangat, banyak ruang kosong, sidebar yang bisa diminimize, tema terang/gelap, serta pilihan font dan warna yang serasi. Semua halaman dirombak, bukan sekadar ganti warna.

Alasan (bacaan kita, belum dikoreksi pemilik): app ini dipakai seharian; tampilan sekarang padat (teks 11–12px, kartu berbingkai di mana-mana, aksen indigo yang dingin) dan sidebar memakan tempat permanen.

## 2. Goals, non-goals, anti-goals

**Goals**
- Sidebar ala Claude yang bisa dilipat ke mode ikon, diingat antar sesi, dan bisa di-toggle dengan `Ctrl+B`.
- Sistem desain tunggal (warna, font, ukuran teks, jarak, radius, bayangan) yang dipakai semua halaman.
- Palet hangat ala Claude untuk Light dan Dark; tema Light/Dark/System tetap ada.
- Semua 6 halaman, 3 modal/banner, dan Quick Capture dibangun ulang di atas komponen bersama.
- Keterbacaan naik: teks isi 14px, hierarki judul jelas.

**Non-goals**
- Tidak ada fitur baru dan tidak ada perubahan perilaku/alur data. Semua tombol, input, dan aksi yang ada sekarang tetap ada dengan fungsi yang sama.
- Tidak ada perubahan backend Rust, skema DB, atau command Tauri.
- Tidak ada pengaturan untuk memilih sendiri warna aksen atau font (keputusan desain: satu kombinasi tetap; lihat §8).
- Ukuran/perilaku jendela Quick Capture (640×148, frameless, transparan, Enter/Esc) tidak berubah.

**Anti-goals** (gagal meski "jalan")
- Ada fungsi yang hilang atau tidak terjangkau setelah redesign.
- Sisa warna `indigo-*` atau gaya lama tercampur dengan gaya baru.
- Quick Capture jadi lebih lambat dibuka/dipakai.
- Meniru aset bermerek Claude/Anthropic (logo, nama, ikon). Yang ditiru hanya *gaya*: palet, tipografi, tata letak.

## 3. Kondisi sekarang (yang disentuh)

- `src/windows/MainCockpit.tsx`: shell — sidebar tetap `w-56` (6 menu, kartu status AI, tombol End Workday), header (tanggal, FocusPill, tombol siklus tema, Quick Capture), banner hotkey/sukses/error, konten `max-w-5xl`.
- `src/index.css`: variabel `--wp-*` untuk latar/teks/border; Tailwind v4 dengan varian `dark` via `data-theme`.
- Aksen `indigo-*` tertulis langsung ±170 kali; status pakai `emerald/amber/red-*` langsung.
- `src/lib/theme.ts` + `App.tsx`: tema dari `settings.theme` (backend), diterapkan ke `<html data-theme>`.
- Halaman: Today (528 baris), AI Standup & Brag + Message Polisher (593+169), Meeting Notes (647), History (158), Obsidian Sync (345), Settings (818). Modal: FocusRecovery, ShutdownRitual; banner MorningCarryOver; FocusPill.
- Tidak ada test suite; verifikasi = `npm run build` (tsc) + cek visual. Mode "Browser Preview" (`npm run dev`, `isTauriRuntime()` false) bisa dipakai untuk cek tampilan.

## 4. Approaches

| | Pendekatan | Trade-off |
|---|---|---|
| **A (dipilih)** | Design tokens + komponen dasar sendiri dulu, lalu tiap halaman dibangun ulang di atasnya. Radix dipakai hanya untuk primitif yang sulit (Dialog, Tooltip, DropdownMenu). | Konsisten, satu sumber kebenaran; hasil baru terlihat setelah fondasi jadi. |
| B | Restyle halaman satu per satu langsung tanpa komponen bersama. | Cepat terlihat, tapi kelas duplikat dan halaman lama-lama beda gaya. Tidak cocok untuk redesign total. |
| C | shadcn/ui + Radix penuh, di-tema ala Claude. | Primitif lengkap & aksesibel; dependensi lebih banyak dan cenderung terasa "generic shadcn". |

Pemilik memilih **A**.

## 5. Sistem desain

### 5.1 Warna (CSS variables, dipetakan ke Tailwind v4 `@theme`)

Semua warna lewat token; tidak ada lagi kelas warna Tailwind mentah (`indigo-*`, `slate-*`, `emerald-*`, dll.) di komponen. Token didaftarkan di `@theme inline` sehingga bisa dipakai sebagai `bg-bg`, `bg-surface`, `text-fg-muted`, `border-border`, `bg-accent`, `text-accent`, `bg-accent-soft`, `text-success`, dsb.

| Token | Light | Dark | Pemakaian |
|---|---|---|---|
| `bg` | `#FAF9F5` | `#262624` | latar konten |
| `sidebar` | `#F5F4EE` | `#1F1E1D` | sidebar |
| `surface` | `#FFFFFF` | `#30302E` | kartu, input, modal |
| `surface-2` | `#F0EEE6` | `#3A3936` | area sekunder, kbd, segmented bg |
| `hover` | `#ECEAE1` | `#3A3936` | hover baris/menu |
| `border` | `#E8E6DC` | `#3E3D39` | garis halus |
| `border-strong` | `#D4D1C4` | `#52504B` | input fokus non-aksen, divider tegas |
| `fg` | `#1F1E1D` | `#F5F4EE` | teks utama |
| `fg-secondary` | `#3D3D3A` | `#DDDAD0` | teks isi |
| `fg-muted` | `#6B6A65` | `#A6A39A` | label, metadata |
| `fg-subtle` | `#8F8D85` | `#7D7A72` | placeholder, hint |
| `accent` | `#C96442` | `#D97757` | tombol utama, item aktif, link, fokus |
| `accent-hover` | `#B5573A` | `#E08A6D` | hover tombol utama |
| `accent-fg` | `#FFFFFF` | `#FFFFFF` | teks di atas aksen |
| `accent-soft` | `rgba(201,100,66,.10)` | `rgba(217,119,87,.14)` | latar pill/aktif |
| `success` / `success-soft` | `#4D7C4F` / 10% | `#7FB77E` / 14% | focus running, AI siap |
| `warning` / `warning-soft` | `#A86B12` / 10% | `#E0A84B` / 14% | paused, hotkey conflict |
| `danger` / `danger-soft` | `#B4412F` / 10% | `#E5735F` / 14% | error, hapus |
| `ring` | = `accent` @ 40% | = `accent` @ 45% | focus ring |

Builder boleh menyetel nilai hex sedikit untuk kontras (target WCAG AA: teks isi ≥ 4.5:1, `fg-muted` ≥ 4.5:1 di `bg`), selama karakternya tetap hangat (krem/abu hangat + aksen tanah liat).

Tag log (`#win`, `#task`, `#blocker`, dll. di `src/lib/tags.ts`) dipetakan ke token: win → success, blocker → danger, task → accent, lainnya → netral (`surface-2` + `fg-muted`).

### 5.2 Tipografi

- **Sans (UI & isi):** Inter Variable, dibundel via `@fontsource-variable/inter` (offline). Fallback: `"Segoe UI Variable", system-ui`.
- **Serif (judul halaman & sapaan):** Source Serif 4 Variable via `@fontsource-variable/source-serif-4`. Dipakai hanya untuk judul halaman, sapaan di Today, dan judul modal — sisanya sans (seperti Claude).
- **Mono:** `"Cascadia Code", "JetBrains Mono", ui-monospace` (sistem, tidak dibundel).
- Skala: judul halaman serif 26/32 semibold-ish (wght ~500); judul seksi sans 15/22 semibold; isi 14/22; kecil 13/18; meta 12/16. Label UPPERCASE tracking-wide dihapus — diganti judul seksi biasa.

### 5.3 Bentuk & ruang

- Radius: kontrol 8px, kartu 12px, modal 16px, pill 999px.
- Bayangan: hampir tidak ada; kartu pakai border 1px `border` saja. Modal & dropdown: bayangan lembut (`0 8px 30px rgba(0,0,0,.12)`, dark `.4`).
- Jarak: grid 4px; antar seksi halaman 24–32px; padding kartu 20px.
- Konten halaman: kolom tengah `max-w-[880px]` untuk halaman satu kolom (History, Obsidian, Settings), `max-w-[1120px]` untuk halaman dua kolom (Today, AI, Meetings). Peralihan dua kolom → satu kolom memakai container query pada area konten (bukan media query jendela), karena lebar sidebar berubah 260/56px.
- Gerak: transisi 150–200ms ease-out; sidebar width 200ms; hormati `prefers-reduced-motion`.

## 6. Komponen dasar (`src/components/ui/`)

Semua memakai token di atas. Varian ditulis dengan helper kecil `cn()` (bisa pakai `clsx`; tidak perlu `cva`).

- `Button` — varian `primary` (aksen), `secondary` (surface + border), `ghost`, `danger`; ukuran `sm`/`md`; dukung ikon kiri & state `loading`.
- `IconButton` — tombol ikon persegi, wajib `label` (dipakai untuk tooltip + `aria-label`).
- `Card` (+ `CardHeader` judul/deskripsi/aksi) — pengganti `<section className="rounded-xl border ...">`.
- `PageHeader` — judul serif, subjudul, slot aksi kanan.
- `Input`, `Textarea` (auto-grow opsional), `Select` (native `<select>` yang di-style), `Field` (label + hint + error).
- `SegmentedControl` — untuk pilihan 2–4 opsi (tema, provider, mode AI).
- `Badge` / `Tag` — netral, accent, success, warning, danger.
- `Banner` — inline info/success/warning/error dengan tombol tutup & aksi opsional.
- `Switch` — toggle on/off (pengganti checkbox untuk pengaturan boolean).
- `Kbd`, `Spinner`, `EmptyState` (ikon + teks + aksi).
- `Dialog` (Radix `@radix-ui/react-dialog`) — dipakai FocusRecovery & ShutdownRitual; focus trap, Esc/klik luar menutup ShutdownRitual; FocusRecovery tetap wajib dijawab (tidak bisa ditutup tanpa memilih), seperti sekarang.
- `Tooltip` (Radix `@radix-ui/react-tooltip`) — dipakai sidebar mode ikon & IconButton.
- `DropdownMenu` (Radix `@radix-ui/react-dropdown-menu`) — menu tema/akun di kaki sidebar.

## 7. Shell aplikasi (MainCockpit)

```
┌───────────────┬──────────────────────────────────────────────┐
│ [≡] WorkPulse │  Today                       ● Focus 45:00  ⚡│  ← top bar tipis per halaman
│               │  Wednesday, 17 Dec · 09:00–17:30              │
│ ◉ Today       │──────────────────────────────────────────────│
│ ✦ AI Standup  │                                              │
│ ▤ Meetings    │          (konten halaman, kolom tengah)      │
│ ⟲ History     │                                              │
│ ◆ Obsidian    │                                              │
│               │                                              │
│ ─────────     │                                              │
│ [☾ End day]   │                                              │
│ ● Groq · local│                                              │
│ ⚙ Settings ▾  │                                              │
└───────────────┴──────────────────────────────────────────────┘
 lebar 260px            dilipat → 56px, ikon saja + tooltip
```

- **Sidebar**: latar `sidebar`, tanpa border kanan keras (pakai `border` tipis). Atas: tombol toggle (ikon `PanelLeft`) + nama app (ikon app sendiri dari `assets/icon.svg`, bukan logo Claude). Menu utama: Today, AI Standup & Brag, Meeting Notes, History & Search, Obsidian Sync. Item aktif = latar `hover`/`accent-soft` + teks `fg` + ikon `accent`; tidak pakai border kartu.
- **Kaki sidebar**: tombol "End Workday" (`secondary` dengan ikon bulan; aksen hanya di ikon), baris status AI (titik `success`/`fg-subtle` + label provider + "Local"/"Browser Preview"), lalu Settings. Di sebelah Settings ada `DropdownMenu` cepat untuk tema (Light/Dark/System). Tombol siklus tema di header dihapus.
- **Mode dilipat (56px)**: hanya ikon; label muncul sebagai Tooltip di kanan. End Workday → IconButton; status AI → titik saja (tooltip berisi label lengkap).
- **Toggle**: klik tombol, atau `Ctrl+B` (keydown di window utama, abaikan saat fokus di input/textarea). Status disimpan di `localStorage` key `wp.sidebarCollapsed`.
- **Otomatis**: bila lebar jendela < 1000px saat start/resize, sidebar otomatis dilipat (tanpa menimpa preferensi tersimpan; begitu lebar ≥ 1000px kembali ke preferensi).
- **Top bar per halaman**: kiri `PageHeader` (judul serif + subjudul tanggal/jam kerja, untuk Today); kanan FocusPill + tombol Quick Capture (`secondary`, dengan `Kbd` hotkey). Halaman lain: judul halaman + deskripsi singkat.
- **Banner** (hotkey conflict, sukses shutdown, error): komponen `Banner` di bawah top bar, di dalam kolom konten (bukan strip selebar layar). Sukses shutdown tetap hilang otomatis 5 detik.
- Pindah halaman: fade-in konten 150ms; posisi scroll per halaman di-reset ke atas.

## 8. Tema

- Tetap 3 mode: Light, Dark, System (disimpan di `settings.theme` backend seperti sekarang; `applyTheme` dipertahankan).
- Pemilih tema: `SegmentedControl` di Settings › Appearance + dropdown cepat di kaki sidebar.
- Default untuk instalasi baru tetap mengikuti backend (sekarang `dark`).
- **Keputusan desain (call kita):** tidak ada pemilih warna aksen/font. Pemilik memilih "redesign" ketimbang kustomisasi; satu kombinasi tetap lebih konsisten. Token disusun sehingga menambah pemilih aksen nanti cukup menimpa 4 variabel `accent*`.
- `index.html`: ganti `selection:bg-indigo-500/30` ke token aksen; set `data-theme` awal sebelum React render (skrip inline kecil membaca `localStorage` cache tema terakhir) supaya tidak ada kedip putih/gelap saat start.

## 9. Halaman (dibangun ulang, fungsi sama)

Untuk setiap halaman: pakai `PageHeader` + `Card`/komponen dasar; hapus label uppercase; teks isi 14px; empty state memakai `EmptyState`; semua aksi & field yang ada sekarang tetap ada.

- **Today**: sapaan serif ("Good morning" / "Good afternoon" / "Good evening" sesuai jam) + tanggal. Banner carry-over pagi (MorningCarryOver) di atas. Dua kolom bila area konten ≥ 960px (container query): kiri Top 3 Priorities (daftar dengan checkbox bulat beraksen, input tambah di bawah daftar) + Parking Lot, seperti sekarang; kanan Log hari ini dengan composer ala chat di atas daftar (input besar membulat, pemilih tag, tombol kirim ikon). Di bawah 960px menjadi satu kolom. Tidak ada kartu/ringkasan baru.
- **AI Standup & Brag**: `SegmentedControl` di atas untuk sub-tab yang ada sekarang (Standup & Brag / Message Polisher); di dalam Standup & Brag, `SegmentedControl` kedua untuk jenis (Standup / Brag). Message Polisher (`MessagePolisherPanel.tsx`) ikut dua kolom: draf kasar kiri, hasil kanan. Dua kolom: kiri sumber (pilih log), kanan hasil (editor textarea besar). Aksi persis seperti sekarang, hanya ditata ulang: Generate AI (primary), Generate Offline, Save to History / Update History, Copy Markdown, Download .md. Tidak ada aksi baru. Bila AI belum siap: `EmptyState` dengan tombol ke Settings. Riwayat dokumen di bawah sebagai daftar kartu ringkas.
- **Meeting Notes**: dua kolom: kiri catatan mentah (judul + textarea besar), kanan hasil (ringkasan, action items sebagai daftar yang bisa diedit, draf follow-up). Pencarian catatan di bawah.
- **History & Search**: kolom pencarian besar di atas (gaya search bar membulat), hasil sebagai daftar dikelompokkan per tanggal dengan `Tag`.
- **Obsidian Sync**: kartu konfigurasi vault (field path + tombol pilih folder), kartu status/peringatan via `Banner`, riwayat sync sebagai daftar.
- **Settings**: satu kolom, dikelompokkan dengan judul seksi + `Card`: Appearance, AI Provider, Notifications & Focus, Workday, Shortcuts & Startup, Data & Backup. Pilihan 2–4 opsi memakai `SegmentedControl`; toggle on/off memakai `Switch`.
- **Modal** (FocusRecovery, ShutdownRitual): `Dialog` dengan judul serif, isi dan tombol sama seperti sekarang.
- **FocusPill**: pill netral `surface-2`; running → titik `success` berdenyut; paused → `warning`; tombol aksi kecil di dalam pill.

## 10. Quick Capture

Ukuran, perilaku, dan shortcut tidak berubah. Tampilan: kontainer membulat 16px, latar `surface`, border `border`, bayangan modal; input font 16px; pemilih tag pakai gaya `Select` baru; hint `Kbd` (Enter / Esc) di kanan. Mengikuti tema aktif.

## 11. Dependensi baru

- `@fontsource-variable/inter`, `@fontsource-variable/source-serif-4`
- `@radix-ui/react-dialog`, `@radix-ui/react-tooltip`, `@radix-ui/react-dropdown-menu`
- `clsx`

## 12. Urutan kerja & verifikasi

1. Token + font + `@theme` di `index.css`; skrip anti-kedip di `index.html`.
2. Komponen dasar di `src/components/ui/`.
3. Shell: sidebar collapsible, top bar, banner.
4. Halaman satu per satu (Today → AI → Meetings → History → Obsidian → Settings), lalu modal, FocusPill, Quick Capture.
5. Bersih-bersih: `grep` memastikan tidak ada `indigo-`, `slate-`, `emerald-`, `amber-`, `red-` mentah dan tidak ada `var(--wp-*)` lama yang tersisa; variabel lama dihapus.

Verifikasi tiap langkah: `npm run build` lulus; cek visual di Browser Preview (`npm run dev`) untuk Light & Dark, sidebar terbuka & terlipat, lebar jendela 880px (minimum) dan 1400px — di 1400px dengan sidebar terbuka Today/AI/Meetings tampil dua kolom, di 880px satu kolom; akhirnya cek di app Tauri (`npm run tauri dev`) termasuk Quick Capture. Checklist fungsi per halaman: setiap tombol/field yang ada di versi lama masih ada dan berfungsi.

## 13. Diserahkan ke builder

- Nilai hex final dalam batas §5.1 (demi kontras).
- Pilihan ikon lucide per menu.
- Detail animasi, susunan field di dalam tiap kartu, dan pembagian komponen per file.
- Teks UI tetap bahasa Inggris seperti sekarang; perbaikan wording kecil boleh.
