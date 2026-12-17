import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Database,
  Download,
  KeyRound,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  ShieldAlert,
  Sun,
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
import { applyTheme } from "../../lib/theme";
import type { AiProviderKind, AppSettings, HealthStatus, ThemeMode } from "../../lib/types";

const HOTKEY_PRESETS = ["Ctrl+Alt+Space", "Alt+Shift+Space", "Ctrl+Shift+L"] as const;
const GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"] as const;
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"] as const;

const THEME_OPTIONS: { id: ThemeMode; label: string; icon: typeof Moon }[] = [
  { id: "dark", label: "Dark", icon: Moon },
  { id: "light", label: "Light", icon: Sun },
  { id: "system", label: "System", icon: Monitor },
];

interface SettingsViewProps {
  onSettingsUpdated?: (settings: AppSettings) => void;
}

export function SettingsView({ onSettingsUpdated }: SettingsViewProps) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const [theme, setTheme] = useState<ThemeMode>("dark");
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
      setTheme(s.theme);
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

  const handleSelectTheme = async (nextTheme: ThemeMode) => {
    setError(null);
    setTheme(nextTheme);
    applyTheme(nextTheme);
    try {
      const updated = await updateSettings({ theme: nextTheme });
      setSettings(updated);
      onSettingsUpdated?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save theme");
    }
  };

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
      setSaveMsg("Workday & shutdown schedule saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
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
      setFocusMsg("Focus & wellness settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save focus settings");
    }
  };

  const handleSaveAiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAiMsg(null);
    if ((aiProvider === "groq" || aiProvider === "gemini") && !aiPrivacyAck) {
      setError("Please check the privacy disclosure before enabling a cloud AI provider.");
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
      setAiMsg("AI configuration saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save AI configuration");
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
        `${activeCloudProvider.toUpperCase()} API key stored securely in OS Credential Manager.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save API key");
    }
  };

  const handleDeleteApiKey = async () => {
    setError(null);
    setAiMsg(null);
    try {
      const updated = await deleteAiApiKey(activeCloudProvider);
      setSettings(updated);
      onSettingsUpdated?.(updated);
      setAiMsg(`${activeCloudProvider.toUpperCase()} API key removed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove API key");
    }
  };

  const handleTestAi = async () => {
    if (aiProvider === "none") return;
    setError(null);
    setAiMsg(`Testing ${aiProvider} connection...`);
    try {
      const msg = await testAiConnection(aiProvider);
      setAiMsg(msg);
    } catch (err) {
      setAiMsg(null);
      setError(err instanceof Error ? err.message : "AI connection test failed");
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
      setHotkeyMsg(`Active shortcut: ${status.shortcut}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Shortcut conflicted or invalid");
    }
  };

  const handleTestNotification = async () => {
    setNotifyMsg(null);
    try {
      await sendTestNotification();
      setNotifyMsg("Toast notification sent!");
    } catch (err) {
      setNotifyMsg(err instanceof Error ? err.message : "Failed to send notification");
    }
  };

  const handleToggleAutostart = async (next: boolean) => {
    setError(null);
    try {
      const actual = await setAutostartEnabled(next);
      setAutostart(actual);
      setSaveMsg(actual ? "Windows autostart enabled." : "Windows autostart disabled.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update Windows autostart");
    }
  };

  const handleExportBackup = async () => {
    setError(null);
    setBackupMsg(null);
    try {
      const path = await exportDbBackup();
      if (path) {
        setBackupMsg(`Backup saved to: ${path}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export database backup");
    }
  };

  const handleRestoreBackup = async () => {
    setError(null);
    setBackupMsg(null);
    try {
      const ok = await restoreDbBackup();
      if (ok) {
        setBackupMsg("Database restored successfully. Data has been refreshed.");
        void healthCheck().then(setHealth).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to restore database");
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Appearance Theme */}
      <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--wp-text)]">Appearance Theme</h2>
              <p className="text-xs text-[var(--wp-muted)]">
                Choose Dark, Light, or follow your Windows theme automatically.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-1 text-xs">
            {THEME_OPTIONS.map(({ id, label, icon: Icon }) => {
              const active = theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void handleSelectTheme(id)}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                    active
                      ? "bg-indigo-500 text-white"
                      : "text-[var(--wp-muted)] hover:text-[var(--wp-text)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Multi-Provider AI + Privacy Disclosure */}
      <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-[var(--wp-text)]">
              Free AI Provider &amp; Privacy
            </h2>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <span
              className={`rounded-full px-2.5 py-0.5 font-medium ${
                settings?.hasGroqKey
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-[var(--wp-surface)] text-[var(--wp-subtle)]"
              }`}
            >
              Groq Key: {settings?.hasGroqKey ? "Saved" : "Empty"}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-medium ${
                settings?.hasGeminiKey
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-[var(--wp-surface)] text-[var(--wp-subtle)]"
              }`}
            >
              Gemini Key: {settings?.hasGeminiKey ? "Saved" : "Empty"}
            </span>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveAiConfig(e)} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="text-[var(--wp-muted)]">Active Provider</span>
              <select
                value={aiProvider}
                onChange={(e) => setAiProvider(e.target.value as AiProviderKind)}
                className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)]"
              >
                <option value="none">Off (100% Offline / Templates)</option>
                <option value="groq">Groq Free API (BYOK — Recommended Cloud)</option>
                <option value="gemini">Google Gemini Free API (BYOK)</option>
                <option value="ollama">Local Ollama (Opt-in · ≥ 16 GB RAM recommended)</option>
              </select>
            </label>

            {aiProvider === "groq" && (
              <label className="block text-xs">
                <span className="text-[var(--wp-muted)]">Groq Model</span>
                <select
                  value={groqModel}
                  onChange={(e) => setGroqModel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 font-mono text-xs text-[var(--wp-text)]"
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
                <span className="text-[var(--wp-muted)]">Gemini Model</span>
                <select
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 font-mono text-xs text-[var(--wp-text)]"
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
                <span className="text-[var(--wp-muted)]">Local Ollama Model</span>
                <input
                  type="text"
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                  placeholder="qwen2.5:3b"
                  className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 font-mono text-xs text-[var(--wp-text)]"
                />
              </label>
            )}
          </div>

          {aiProvider === "ollama" && (
            <div className="space-y-2">
              <label className="block text-xs">
                <span className="text-[var(--wp-muted)]">Ollama Endpoint URL</span>
                <input
                  type="text"
                  value={ollamaUrl}
                  onChange={(e) => setOllamaUrl(e.target.value)}
                  placeholder="http://localhost:11434"
                  className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 font-mono text-xs text-[var(--wp-text)]"
                />
              </label>
              <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                <strong>100% Offline &amp; Private:</strong> Data never leaves your PC. Note: 3B
                models require ~2.5–4 GB RAM while loaded (16 GB+ RAM recommended).
              </p>
            </div>
          )}

          {(aiProvider === "groq" || aiProvider === "gemini") && (
            <>
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-100">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-1 leading-relaxed">
                    <div className="font-semibold text-amber-800 dark:text-amber-200">
                      Work Data Privacy Notice (
                      {aiProvider === "gemini" ? "Gemini Free Tier" : "Groq Free Tier"})
                    </div>
                    {aiProvider === "gemini" ? (
                      <p>
                        Google Gemini&apos;s unpaid free tier (outside EEA/UK/CH) allows Google to
                        use submitted prompts and responses for product improvement, model training,
                        and human review. <strong>Do not send confidential company or client
                        data</strong> on the Gemini free tier.
                      </p>
                    ) : (
                      <p>
                        Groq&apos;s standard terms prohibit training models on API customer data,
                        though temporary operational logging may apply. Always avoid sending
                        credentials, passwords, or confidential client secrets.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2 text-xs text-[var(--wp-text-secondary)]">
                <input
                  type="checkbox"
                  checked={aiPrivacyAck}
                  onChange={(e) => setAiPrivacyAck(e.target.checked)}
                  className="mt-0.5 accent-indigo-500"
                />
                <span>
                  I understand this cloud provider&apos;s privacy terms and will review/redact
                  sensitive details before sending text.
                </span>
              </label>
            </>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              className="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
            >
              Save AI Configuration
            </button>
            {aiProvider !== "none" && (
              <button
                type="button"
                onClick={() => void handleTestAi()}
                className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)] hover:bg-[var(--wp-hover)]"
              >
                Test Connection
              </button>
            )}
            {aiMsg && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400">{aiMsg}</span>
            )}
          </div>
        </form>

        {(aiProvider === "groq" || aiProvider === "gemini") && (
          <div className="mt-4 border-t border-[var(--wp-border)] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  hasActiveCloudKey
                    ? `•••••••••••• (${activeCloudProvider.toUpperCase()} key saved — enter new key to replace)`
                    : `Paste ${activeCloudProvider.toUpperCase()} API key...`
                }
                className="min-w-[240px] flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 font-mono text-xs text-[var(--wp-text)] placeholder-[var(--wp-subtle)]"
              />
              <button
                type="button"
                onClick={() => void handleSaveApiKey()}
                className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--wp-text)] hover:bg-[var(--wp-hover)]"
              >
                Save Key ({activeCloudProvider})
              </button>
              {hasActiveCloudKey && (
                <button
                  type="button"
                  onClick={() => void handleDeleteApiKey()}
                  className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-xs text-red-700 hover:bg-red-500/20 dark:text-red-300"
                >
                  Remove Key
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Focus Timer, Idle & Micro-Habit Nudges */}
      <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-5">
        <div className="flex items-center gap-2">
          <Timer className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
          <h2 className="text-sm font-semibold text-[var(--wp-text)]">
            Focus Timer, Idle &amp; Micro-Habit Nudges (Optional)
          </h2>
        </div>

        <form onSubmit={(e) => void handleSaveFocus(e)} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="text-[var(--wp-muted)]">Default Focus Duration (minutes)</span>
              <input
                type="number"
                min={5}
                max={180}
                value={focusMinutes}
                onChange={(e) => setFocusMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)]"
              />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--wp-muted)]">
                Idle Auto-Pause Threshold (minutes, 0 = off)
              </span>
              <input
                type="number"
                min={0}
                max={60}
                value={idleThresholdMinutes}
                onChange={(e) => setIdleThresholdMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)]"
              />
            </label>
          </div>

          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3 text-xs text-[var(--wp-text-secondary)]">
              <input
                type="checkbox"
                checked={eyeRestEnabled}
                onChange={(e) => setEyeRestEnabled(e.target.checked)}
                className="accent-indigo-500"
              />
              <div>
                <div className="font-medium text-[var(--wp-text)]">20-20-20 Eye Rest</div>
                <div className="text-[11px] text-[var(--wp-subtle)]">
                  Gentle reminder every 20 minutes of focus
                </div>
              </div>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3 text-xs text-[var(--wp-text-secondary)]">
              <input
                type="checkbox"
                checked={waterReminderEnabled}
                onChange={(e) => setWaterReminderEnabled(e.target.checked)}
                className="accent-indigo-500"
              />
              <div>
                <div className="font-medium text-[var(--wp-text)]">Hydration Reminder</div>
                <div className="text-[11px] text-[var(--wp-subtle)]">
                  Subtle notification every 60 minutes of focus
                </div>
              </div>
            </label>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
            >
              Save Focus Settings
            </button>
            {focusMsg && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400">{focusMsg}</span>
            )}
          </div>
        </form>
      </section>

      {/* Workday & Cutoff */}
      <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-5">
        <h2 className="text-sm font-semibold text-[var(--wp-text)]">
          Workday Schedule &amp; Cutoff
        </h2>
        <p className="mt-1 text-xs text-[var(--wp-muted)]">
          Logs created after midnight but before the cutoff hour remain attached to the current
          workday.
        </p>

        <form onSubmit={(e) => void handleSaveWorkday(e)} className="mt-4 grid gap-3 sm:grid-cols-4">
          <label className="block text-xs">
            <span className="text-[var(--wp-muted)]">Work Start</span>
            <input
              type="time"
              value={workStart}
              onChange={(e) => setWorkStart(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)]"
            />
          </label>
          <label className="block text-xs">
            <span className="text-[var(--wp-muted)]">Work End</span>
            <input
              type="time"
              value={workEnd}
              onChange={(e) => setWorkEnd(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)]"
            />
          </label>
          <label className="block text-xs">
            <span className="text-[var(--wp-muted)]">Workday Cutoff</span>
            <input
              type="time"
              value={cutoffHour}
              onChange={(e) => setCutoffHour(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)]"
            />
          </label>
          <label className="block text-xs">
            <span className="text-[var(--wp-muted)]">Shutdown Reminder</span>
            <input
              type="time"
              value={shutdownTime}
              onChange={(e) => setShutdownTime(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)]"
            />
          </label>

          <div className="sm:col-span-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--wp-text-secondary)]">
              <input
                type="checkbox"
                checked={autostart}
                onChange={(e) => void handleToggleAutostart(e.target.checked)}
                className="accent-indigo-500"
              />
              <span>Launch on Windows Startup (stays ready in System Tray)</span>
            </label>
          </div>

          <div className="flex items-center gap-3 sm:col-span-4">
            <button
              type="submit"
              className="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
            >
              Save Schedule
            </button>
            {saveMsg && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400">{saveMsg}</span>
            )}
          </div>
        </form>
      </section>

      {/* Global Shortcut */}
      <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-[var(--wp-text)]">
              Quick-Capture Global Shortcut
            </h2>
          </div>
          {settings && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                settings.hotkeyStatus.registered
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
              }`}
            >
              {settings.hotkeyStatus.registered ? (
                <>
                  <CheckCircle2 className="h-3 w-3" /> Active
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3 w-3" /> Conflict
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
                  ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                  : "border-[var(--wp-border)] bg-[var(--wp-surface)] text-[var(--wp-text-secondary)] hover:border-[var(--wp-border-strong)]"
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
            className="w-56 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 font-mono text-xs text-[var(--wp-text)] focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleApplyHotkey(hotkeyInput)}
            className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--wp-text)] hover:bg-[var(--wp-hover)]"
          >
            Apply Shortcut
          </button>
          {hotkeyMsg && (
            <span className="text-xs text-emerald-600 dark:text-emerald-400">{hotkeyMsg}</span>
          )}
        </div>
      </section>

      {/* Backup, Restore & Diagnostics */}
      <section className="space-y-3 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--wp-text)]">
            <Database className="h-4 w-4 text-emerald-500 dark:text-emerald-400" />
            <span>SQLite Local DB</span>
            <span className="font-mono text-[11px] text-[var(--wp-subtle)]">
              {health?.dbPath ?? "..."}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportBackup()}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)] hover:bg-[var(--wp-hover)]"
            >
              <Download className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
              Backup Database (.db)
            </button>
            <button
              type="button"
              onClick={() => void handleRestoreBackup()}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)] hover:bg-[var(--wp-hover)]"
            >
              <Upload className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
              Restore Backup
            </button>
            <button
              type="button"
              onClick={() => void handleTestNotification()}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)] hover:bg-[var(--wp-hover)]"
            >
              <Bell className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
              Test Notification
            </button>
          </div>
        </div>
        {(backupMsg || notifyMsg) && (
          <div className="text-xs text-emerald-600 dark:text-emerald-400">
            {backupMsg ?? notifyMsg}
          </div>
        )}
      </section>
    </div>
  );
}
