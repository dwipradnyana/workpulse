import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Database,
  Download,
  KeyRound,
  Keyboard,
  ShieldAlert,
  Timer,
  Upload,
} from "lucide-react";
import {
  deleteAiApiKey,
  exportDbBackup,
  getAutostartEnabled,
  getSettings,
  healthCheck,
  restoreDbBackup,
  saveAiApiKey,
  sendTestNotification,
  setAutostartEnabled,
  testAiConnection,
  updateHotkey,
  updateSettings,
} from "../../lib/tauri";
import type { AiProviderKind, AppSettings, HealthStatus } from "../../lib/types";

const HOTKEY_PRESETS = ["Ctrl+Alt+Space", "Alt+Shift+Space", "Ctrl+Shift+L"] as const;
const GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"] as const;
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"] as const;

interface SettingsViewProps {
  onSettingsUpdated?: (settings: AppSettings) => void;
}

export function SettingsView({ onSettingsUpdated }: SettingsViewProps) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const [workStart, setWorkStart] = useState("09:00");
  const [workEnd, setWorkEnd] = useState("17:30");
  const [cutoffHour, setCutoffHour] = useState("04:00");
  const [shutdownTime, setShutdownTime] = useState("17:30");
  const [autostart, setAutostart] = useState(false);
  const [focusMinutes, setFocusMinutes] = useState(45);
  const [idleThresholdMinutes, setIdleThresholdMinutes] = useState(5);
  const [waterReminderEnabled, setWaterReminderEnabled] = useState(false);
  const [eyeRestEnabled, setEyeRestEnabled] = useState(false);
  const [hotkeyInput, setHotkeyInput] = useState("Ctrl+Alt+Space");

  const [aiProvider, setAiProvider] = useState<AiProviderKind>("none");
  const [aiPrivacyAck, setAiPrivacyAck] = useState(false);
  const [groqModel, setGroqModel] = useState("llama-3.3-70b-versatile");
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-flash");
  const [ollamaUrl, setOllamaUrl] = useState("http://localhost:11434");
  const [ollamaModel, setOllamaModel] = useState("qwen2.5:3b");
  const [apiKeyInput, setApiKeyInput] = useState("");

  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [focusMsg, setFocusMsg] = useState<string | null>(null);
  const [hotkeyMsg, setHotkeyMsg] = useState<string | null>(null);
  const [aiMsg, setAiMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [notifyMsg, setNotifyMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getSettings().then((s) => {
      setSettings(s);
      setWorkStart(s.workStart);
      setWorkEnd(s.workEnd);
      setCutoffHour(s.workdayCutoffHour);
      setShutdownTime(s.shutdownReminderTime);
      setFocusMinutes(s.focusMinutes);
      setIdleThresholdMinutes(s.idleThresholdMinutes);
      setWaterReminderEnabled(s.waterReminderEnabled);
      setEyeRestEnabled(s.eyeRestEnabled);
      setHotkeyInput(s.hotkey);
      setAiProvider(s.aiProvider);
      setAiPrivacyAck(s.aiPrivacyAcknowledged);
      setGroqModel(s.groqModel);
      setGeminiModel(s.geminiModel);
      setOllamaUrl(s.ollamaUrl);
      setOllamaModel(s.ollamaModel);
    });
    void healthCheck().then(setHealth).catch(() => setHealth(null));
    void getAutostartEnabled().then(setAutostart).catch(() => {});
  }, []);

  const handleSaveWorkday = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaveMsg(null);
    try {
      const updated = await updateSettings({
        workStart,
        workEnd,
        workdayCutoffHour: cutoffHour,
        shutdownReminderTime: shutdownTime,
      });
      setSettings(updated);
      onSettingsUpdated?.(updated);
      setSaveMsg("Pengaturan jam kerja & shutdown tersimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan settings");
    }
  };

  const handleSaveFocus = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFocusMsg(null);
    try {
      const updated = await updateSettings({
        focusMinutes,
        idleThresholdMinutes,
        waterReminderEnabled,
        eyeRestEnabled,
      });
      setSettings(updated);
      onSettingsUpdated?.(updated);
      setFocusMsg("Pengaturan Focus & Wellness tersimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pengaturan fokus");
    }
  };

  const handleSaveAiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAiMsg(null);
    if ((aiProvider === "groq" || aiProvider === "gemini") && !aiPrivacyAck) {
      setError(
        "Centang persetujuan privasi terlebih dahulu sebelum mengaktifkan AI Cloud."
      );
      return;
    }
    try {
      const updated = await updateSettings({
        aiProvider,
        aiPrivacyAcknowledged: aiPrivacyAck,
        groqModel,
        geminiModel,
        ollamaUrl,
        ollamaModel,
      });
      setSettings(updated);
      onSettingsUpdated?.(updated);
      setAiMsg("Konfigurasi AI tersimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan konfigurasi AI");
    }
  };

  const activeCloudProvider = aiProvider === "gemini" ? "gemini" : "groq";
  const hasActiveCloudKey =
    activeCloudProvider === "gemini" ? settings?.hasGeminiKey : settings?.hasGroqKey;

  const handleSaveApiKey = async () => {
    if (!apiKeyInput.trim()) return;
    setError(null);
    setAiMsg(null);
    try {
      const updated = await saveAiApiKey(activeCloudProvider, apiKeyInput);
      setSettings(updated);
      onSettingsUpdated?.(updated);
      setApiKeyInput("");
      setAiMsg(
        `API Key ${activeCloudProvider.toUpperCase()} disimpan aman di Credential Manager OS.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan API Key");
    }
  };

  const handleDeleteApiKey = async () => {
    setError(null);
    setAiMsg(null);
    try {
      const updated = await deleteAiApiKey(activeCloudProvider);
      setSettings(updated);
      onSettingsUpdated?.(updated);
      setAiMsg(`API Key ${activeCloudProvider.toUpperCase()} dihapus.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus API Key");
    }
  };

  const handleTestAi = async () => {
    if (aiProvider === "none") return;
    setError(null);
    setAiMsg(`Menguji koneksi ${aiProvider}...`);
    try {
      const msg = await testAiConnection(aiProvider);
      setAiMsg(msg);
    } catch (err) {
      setAiMsg(null);
      setError(err instanceof Error ? err.message : "Tes koneksi AI gagal");
    }
  };

  const handleApplyHotkey = async (targetShortcut: string) => {
    setError(null);
    setHotkeyMsg(null);
    try {
      const status = await updateHotkey(targetShortcut);
      setHotkeyInput(status.shortcut);
      const refreshed = await getSettings();
      setSettings(refreshed);
      onSettingsUpdated?.(refreshed);
      setHotkeyMsg(`Shortcut aktif: ${status.shortcut}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Shortcut bentrok atau tidak valid");
    }
  };

  const handleTestNotification = async () => {
    setNotifyMsg(null);
    try {
      await sendTestNotification();
      setNotifyMsg("Toast notification terkirim!");
    } catch (err) {
      setNotifyMsg(err instanceof Error ? err.message : "Gagal kirim notifikasi");
    }
  };

  const handleToggleAutostart = async (next: boolean) => {
    setError(null);
    try {
      const actual = await setAutostartEnabled(next);
      setAutostart(actual);
      setSaveMsg(actual ? "Autostart Windows diaktifkan." : "Autostart Windows dinonaktifkan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah autostart Windows");
    }
  };

  const handleExportBackup = async () => {
    setError(null);
    setBackupMsg(null);
    try {
      const path = await exportDbBackup();
      if (path) {
        setBackupMsg(`Backup tersimpan di: ${path}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal export backup database");
    }
  };

  const handleRestoreBackup = async () => {
    setError(null);
    setBackupMsg(null);
    try {
      const ok = await restoreDbBackup();
      if (ok) {
        setBackupMsg("Database berhasil di-restore. Data telah diperbarui.");
        void healthCheck().then(setHealth).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal restore database");
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Multi-Provider AI (Groq, Gemini Free, Ollama Opt-in) */}
      <section className="rounded-xl border border-[#262E40] bg-[#141824] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              AI Provider Gratis &amp; Privasi
            </h2>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <span
              className={`rounded-full px-2.5 py-0.5 font-medium ${
                settings?.hasGroqKey
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-[#0F1219] text-[#64748B]"
              }`}
            >
              Groq Key: {settings?.hasGroqKey ? "Ada" : "Kosong"}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-medium ${
                settings?.hasGeminiKey
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-[#0F1219] text-[#64748B]"
              }`}
            >
              Gemini Key: {settings?.hasGeminiKey ? "Ada" : "Kosong"}
            </span>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveAiConfig(e)} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="text-[#94A3B8]">Provider Aktif</span>
              <select
                value={aiProvider}
                onChange={(e) => setAiProvider(e.target.value as AiProviderKind)}
                className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#F1F5F9]"
              >
                <option value="none">Off (100% Offline / Template)</option>
                <option value="groq">Groq Free API (BYOK — Rekomendasi Cloud)</option>
                <option value="gemini">Google Gemini Free API (BYOK)</option>
                <option value="ollama">Ollama Lokal (Opt-in · RAM ≥ 16 GB)</option>
              </select>
            </label>

            {aiProvider === "groq" && (
              <label className="block text-xs">
                <span className="text-[#94A3B8]">Model Groq</span>
                <select
                  value={groqModel}
                  onChange={(e) => setGroqModel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 font-mono text-xs text-[#F1F5F9]"
                >
                  {GROQ_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {aiProvider === "gemini" && (
              <label className="block text-xs">
                <span className="text-[#94A3B8]">Model Gemini</span>
                <select
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 font-mono text-xs text-[#F1F5F9]"
                >
                  {GEMINI_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {aiProvider === "ollama" && (
              <label className="block text-xs">
                <span className="text-[#94A3B8]">Model Ollama Lokal</span>
                <input
                  type="text"
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                  placeholder="qwen2.5:3b"
                  className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 font-mono text-xs text-[#F1F5F9]"
                />
              </label>
            )}
          </div>

          {aiProvider === "ollama" && (
            <div className="space-y-2">
              <label className="block text-xs">
                <span className="text-[#94A3B8]">Endpoint URL Ollama</span>
                <input
                  type="text"
                  value={ollamaUrl}
                  onChange={(e) => setOllamaUrl(e.target.value)}
                  placeholder="http://localhost:11434"
                  className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 font-mono text-xs text-[#F1F5F9]"
                />
              </label>
              <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                <strong>100% Offline &amp; Privat:</strong> Data tidak pernah keluar dari laptop.
                Catatan: Model 3B membutuhkan ~2.5–4 GB RAM saat aktif (disarankan RAM ≥ 16 GB).
              </p>
            </div>
          )}

          {(aiProvider === "groq" || aiProvider === "gemini") && (
            <>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-100">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="space-y-1 leading-relaxed">
                    <div className="font-semibold text-amber-200">
                      Peringatan Privasi{" "}
                      {aiProvider === "gemini" ? "Gemini Free Tier" : "Groq Free Tier"}
                    </div>
                    {aiProvider === "gemini" ? (
                      <p className="text-amber-100/90">
                        Ketentuan kuota gratis Google Gemini (di luar EEA/UK/CH) mengizinkan
                        Google memakai input/output untuk pengembangan produk, pelatihan model, dan
                        tinjauan manusia. <strong>Jangan kirim data rahasia kantor/klien</strong>{" "}
                        menggunakan Gemini Free Tier.
                      </p>
                    ) : (
                      <p className="text-amber-100/90">
                        Ketentuan standar Groq melarang pelatihan model dari data API, namun
                        logging operasional sementara dapat berlaku. Tetap hindari mengirim
                        kredensial, password, atau data rahasia klien.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2 text-xs text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={aiPrivacyAck}
                  onChange={(e) => setAiPrivacyAck(e.target.checked)}
                  className="mt-0.5 accent-indigo-500"
                />
                <span>
                  Saya memahami kebijakan privasi provider cloud ini dan akan meninjau/menyensor
                  teks sebelum dikirim.
                </span>
              </label>
            </>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              className="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
            >
              Simpan Konfigurasi AI
            </button>
            {aiProvider !== "none" && (
              <button
                type="button"
                onClick={() => void handleTestAi()}
                className="rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#E2E8F0] hover:bg-[#1B2130]"
              >
                Test Connection
              </button>
            )}
            {aiMsg && <span className="text-xs text-emerald-400">{aiMsg}</span>}
          </div>
        </form>

        {(aiProvider === "groq" || aiProvider === "gemini") && (
          <div className="mt-4 border-t border-[#262E40] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  hasActiveCloudKey
                    ? `•••••••••••• (${activeCloudProvider.toUpperCase()} key tersimpan — ketik baru untuk mengganti)`
                    : `Paste ${activeCloudProvider.toUpperCase()} API key...`
                }
                className="min-w-[240px] flex-1 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B]"
              />
              <button
                type="button"
                onClick={() => void handleSaveApiKey()}
                className="rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#1B2130]"
              >
                Simpan Key ({activeCloudProvider})
              </button>
              {hasActiveCloudKey && (
                <button
                  type="button"
                  onClick={() => void handleDeleteApiKey()}
                  className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                >
                  Hapus Key
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Focus Timer, Idle & Optional Micro-Habit Nudges */}
      <section className="rounded-xl border border-[#262E40] bg-[#141824] p-5">
        <div className="flex items-center gap-2">
          <Timer className="h-4 w-4 text-indigo-400" />
          <h2 className="text-sm font-semibold text-[#F1F5F9]">
            Focus Timer, Idle &amp; Micro-Habit Nudges (Opsional)
          </h2>
        </div>

        <form onSubmit={(e) => void handleSaveFocus(e)} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="text-[#94A3B8]">Durasi Fokus Default (menit)</span>
              <input
                type="number"
                min={5}
                max={180}
                value={focusMinutes}
                onChange={(e) => setFocusMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#F1F5F9]"
              />
            </label>
            <label className="block text-xs">
              <span className="text-[#94A3B8]">Batas Idle Auto-Pause (menit, 0 = mati)</span>
              <input
                type="number"
                min={0}
                max={60}
                value={idleThresholdMinutes}
                onChange={(e) => setIdleThresholdMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#F1F5F9]"
              />
            </label>
          </div>

          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#262E40] bg-[#0F1219] p-3 text-xs text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={eyeRestEnabled}
                onChange={(e) => setEyeRestEnabled(e.target.checked)}
                className="accent-indigo-500"
              />
              <div>
                <div className="font-medium text-[#F1F5F9]">20-20-20 Eye Rest</div>
                <div className="text-[11px] text-[#64748B]">Pengingat tiap 20 menit fokus</div>
              </div>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#262E40] bg-[#0F1219] p-3 text-xs text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={waterReminderEnabled}
                onChange={(e) => setWaterReminderEnabled(e.target.checked)}
                className="accent-indigo-500"
              />
              <div>
                <div className="font-medium text-[#F1F5F9]">Pengingat Minum Air</div>
                <div className="text-[11px] text-[#64748B]">Notifikasi halus tiap 60 menit fokus</div>
              </div>
            </label>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
            >
              Simpan Pengaturan Focus
            </button>
            {focusMsg && <span className="text-xs text-emerald-400">{focusMsg}</span>}
          </div>
        </form>
      </section>

      {/* Workday & Cutoff */}
      <section className="rounded-xl border border-[#262E40] bg-[#141824] p-5">
        <h2 className="text-sm font-semibold text-[#F1F5F9]">Jam Kerja &amp; Workday Cutoff</h2>
        <p className="mt-1 text-xs text-[#94A3B8]">
          Log yang dibuat setelah tengah malam tetapi sebelum jam cutoff tetap masuk ke hari kerja
          sebelumnya.
        </p>

        <form onSubmit={(e) => void handleSaveWorkday(e)} className="mt-4 grid gap-3 sm:grid-cols-4">
          <label className="block text-xs">
            <span className="text-[#94A3B8]">Jam Mulai</span>
            <input
              type="time"
              value={workStart}
              onChange={(e) => setWorkStart(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#F1F5F9]"
            />
          </label>
          <label className="block text-xs">
            <span className="text-[#94A3B8]">Jam Pulang</span>
            <input
              type="time"
              value={workEnd}
              onChange={(e) => setWorkEnd(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#F1F5F9]"
            />
          </label>
          <label className="block text-xs">
            <span className="text-[#94A3B8]">Workday Cutoff</span>
            <input
              type="time"
              value={cutoffHour}
              onChange={(e) => setCutoffHour(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#F1F5F9]"
            />
          </label>
          <label className="block text-xs">
            <span className="text-[#94A3B8]">Shutdown Reminder</span>
            <input
              type="time"
              value={shutdownTime}
              onChange={(e) => setShutdownTime(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#F1F5F9]"
            />
          </label>

          <div className="sm:col-span-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={autostart}
                onChange={(e) => void handleToggleAutostart(e.target.checked)}
                className="accent-indigo-500"
              />
              <span>Launch on Windows Startup (otomatis jalan di System Tray saat login)</span>
            </label>
          </div>

          <div className="flex items-center gap-3 sm:col-span-4">
            <button
              type="submit"
              className="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
            >
              Simpan Jadwal
            </button>
            {saveMsg && <span className="text-xs text-emerald-400">{saveMsg}</span>}
          </div>
        </form>
      </section>

      {/* Global Shortcut */}
      <section className="rounded-xl border border-[#262E40] bg-[#141824] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              Global Shortcut Quick-Capture
            </h2>
          </div>
          {settings && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                settings.hotkeyStatus.registered
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {settings.hotkeyStatus.registered ? (
                <>
                  <CheckCircle2 className="h-3 w-3" /> Aktif
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3 w-3" /> Bentrok
                </>
              )}
            </span>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {HOTKEY_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => void handleApplyHotkey(preset)}
              className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
                settings?.hotkey === preset
                  ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-300"
                  : "border-[#262E40] bg-[#0F1219] text-[#CBD5E1] hover:border-[#3B4666]"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={hotkeyInput}
            onChange={(e) => setHotkeyInput(e.target.value)}
            className="w-56 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 font-mono text-xs text-[#F1F5F9] focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleApplyHotkey(hotkeyInput)}
            className="rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#1B2130]"
          >
            Terapkan Shortcut
          </button>
          {hotkeyMsg && <span className="text-xs text-emerald-400">{hotkeyMsg}</span>}
        </div>
      </section>

      {/* Backup, Restore & Diagnostics */}
      <section className="space-y-3 rounded-xl border border-[#262E40] bg-[#141824]/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#E2E8F0]">
            <Database className="h-4 w-4 text-emerald-400" />
            <span>SQLite Local DB</span>
            <span className="font-mono text-[11px] text-[#64748B]">
              {health?.dbPath ?? "..."}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportBackup()}
              className="flex items-center gap-1.5 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#E2E8F0] hover:bg-[#1B2130]"
            >
              <Download className="h-3.5 w-3.5 text-indigo-400" />
              Backup Database (.db)
            </button>
            <button
              type="button"
              onClick={() => void handleRestoreBackup()}
              className="flex items-center gap-1.5 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#E2E8F0] hover:bg-[#1B2130]"
            >
              <Upload className="h-3.5 w-3.5 text-amber-400" />
              Restore Backup
            </button>
            <button
              type="button"
              onClick={() => void handleTestNotification()}
              className="flex items-center gap-1.5 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#E2E8F0] hover:bg-[#1B2130]"
            >
              <Bell className="h-3.5 w-3.5 text-indigo-400" />
              Test Notification
            </button>
          </div>
        </div>
        {(backupMsg || notifyMsg) && (
          <div className="text-xs text-emerald-400">{backupMsg ?? notifyMsg}</div>
        )}
      </section>
    </div>
  );
}
