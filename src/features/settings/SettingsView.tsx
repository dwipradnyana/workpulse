import { useEffect, useState } from "react";
import { AlertTriangle, Bell, CheckCircle2, Database, Download, Monitor, Moon, Sun, Upload } from "lucide-react";
import {
  Badge,
  Banner,
  Button,
  Card,
  CardHeader,
  Dialog,
  Field,
  FilterChip,
  Input,
  SegmentedControl,
  Select,
  Switch,
} from "../../components/ui";
import {
  deleteAiApiKey,
  exportDbBackup,
  getAutostartEnabled,
  getSettings,
  healthCheck,
  pickDbBackup,
  restoreDbBackup,
  saveAiApiKey,
  sendTestNotification,
  setAutostartEnabled,
  testAiConnection,
  updateHotkey,
  updateSettings,
} from "../../lib/tauri";
import { unlinkAllDrafts } from "../../lib/editors";
import { errorText } from "../../lib/errorText";
import { applyTheme } from "../../lib/theme";
import { undoToasts } from "../../lib/undoToasts";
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
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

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

  const handlePickBackup = async () => {
    setError(null);
    setBackupMsg(null);
    setRestoreError(null);
    try {
      setRestorePath(await pickDbBackup());
    } catch (err) {
      setError(errorText(err, "Failed to open the backup file"));
    }
  };

  const handleRestoreBackup = async () => {
    if (!restorePath || restoring) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      await restoreDbBackup(restorePath);
      undoToasts.clear();
      unlinkAllDrafts();
      setRestorePath(null);
      setBackupMsg("Database restored successfully. Data has been refreshed.");
      void healthCheck().then(setHealth).catch(() => {});
    } catch (err) {
      setRestoreError(errorText(err, "Failed to restore database"));
    } finally {
      setRestoring(false);
    }
  };

  const sectionTitle = "mb-3 text-[13px] font-medium text-fg-muted";
  const inlineMsg = (msg: string | null) =>
    msg ? <span className="text-[13px] text-success">{msg}</span> : null;

  return (
    <div className="space-y-8">
      <Dialog
        open={restorePath !== null}
        onOpenChange={(open) => !open && setRestorePath(null)}
        dismissible={!restoring}
        size="sm"
        title="Replace your current data?"
        description="Everything in WorkPulse will be replaced by this backup. A safety copy of your current data is saved first."
        footer={
          <>
            <Button disabled={restoring} onClick={() => setRestorePath(null)}>
              Keep current data
            </Button>
            <Button variant="danger" loading={restoring} onClick={() => void handleRestoreBackup()}>
              {restoring ? "Replacing..." : "Replace data"}
            </Button>
          </>
        }
      >
        <p className="font-mono text-xs break-all text-fg-secondary">{restorePath}</p>
        {restoreError && (
          <Banner tone="danger" className="mt-3">
            {restoreError}
          </Banner>
        )}
      </Dialog>

      {error && <Banner tone="danger">{error}</Banner>}

      {/* Appearance */}
      <section>
        <h2 className={sectionTitle}>Appearance</h2>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-fg">Theme</div>
              <p className="text-[13px] text-fg-muted">Choose Dark, Light, or follow your Windows theme automatically.</p>
            </div>
            <SegmentedControl
              ariaLabel="Theme"
              value={theme}
              onChange={(next) => void handleSelectTheme(next)}
              options={THEME_OPTIONS.map(({ id, label, icon }) => ({ value: id, label, icon }))}
            />
          </div>
        </Card>
      </section>

      {/* AI provider */}
      <section>
        <h2 className={sectionTitle}>AI Provider</h2>
        <Card>
          <CardHeader
            title="Free AI Provider & Privacy"
            actions={
              <>
                <Badge tone={settings?.hasGroqKey ? "success" : "neutral"}>
                  Groq Key: {settings?.hasGroqKey ? "Saved" : "Empty"}
                </Badge>
                <Badge tone={settings?.hasGeminiKey ? "success" : "neutral"}>
                  Gemini Key: {settings?.hasGeminiKey ? "Saved" : "Empty"}
                </Badge>
              </>
            }
          />

          <form onSubmit={(e) => void handleSaveAiConfig(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Active Provider">
                <Select value={aiProvider} onChange={(e) => setAiProvider(e.target.value as AiProviderKind)}>
                  <option value="none">Off (100% Offline / Templates)</option>
                  <option value="groq">Groq Free API (BYOK — Recommended Cloud)</option>
                  <option value="gemini">Google Gemini Free API (BYOK)</option>
                  <option value="ollama">Local Ollama (Opt-in · ≥ 16 GB RAM recommended)</option>
                </Select>
              </Field>

              {aiProvider === "groq" && (
                <Field label="Groq Model">
                  <Select value={groqModel} onChange={(e) => setGroqModel(e.target.value)} className="font-mono text-[13px]">
                    {GROQ_MODELS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}

              {aiProvider === "gemini" && (
                <Field label="Gemini Model">
                  <Select value={geminiModel} onChange={(e) => setGeminiModel(e.target.value)} className="font-mono text-[13px]">
                    {GEMINI_MODELS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}

              {aiProvider === "ollama" && (
                <Field label="Local Ollama Model">
                  <Input
                    value={ollamaModel}
                    onChange={(e) => setOllamaModel(e.target.value)}
                    placeholder="qwen2.5:3b"
                    className="font-mono text-[13px]"
                  />
                </Field>
              )}
            </div>

            {aiProvider === "ollama" && (
              <>
                <Field label="Ollama Endpoint URL">
                  <Input
                    value={ollamaUrl}
                    onChange={(e) => setOllamaUrl(e.target.value)}
                    placeholder="http://localhost:11434"
                    className="font-mono text-[13px]"
                  />
                </Field>
                <Banner tone="success">
                  <strong className="font-semibold">100% Offline &amp; Private:</strong> Data never leaves your PC. Note: 3B
                  models require ~2.5–4 GB RAM while loaded (16 GB+ RAM recommended).
                </Banner>
              </>
            )}

            {(aiProvider === "groq" || aiProvider === "gemini") && (
              <>
                <Banner tone="warning">
                  <div className="font-semibold text-fg">
                    Work Data Privacy Notice ({aiProvider === "gemini" ? "Gemini Free Tier" : "Groq Free Tier"})
                  </div>
                  {aiProvider === "gemini" ? (
                    <p className="mt-1">
                      Google Gemini&apos;s unpaid free tier (outside EEA/UK/CH) allows Google to use submitted prompts and
                      responses for product improvement, model training, and human review.{" "}
                      <strong className="font-semibold">Do not send confidential company or client data</strong> on the
                      Gemini free tier.
                    </p>
                  ) : (
                    <p className="mt-1">
                      Groq&apos;s standard terms prohibit training models on API customer data, though temporary
                      operational logging may apply. Always avoid sending credentials, passwords, or confidential client
                      secrets.
                    </p>
                  )}
                </Banner>

                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-fg-secondary">
                  <input
                    type="checkbox"
                    checked={aiPrivacyAck}
                    onChange={(e) => setAiPrivacyAck(e.target.checked)}
                    className="mt-1 h-3.5 w-3.5 shrink-0 accent-accent"
                  />
                  <span>
                    I understand this cloud provider&apos;s privacy terms and will review/redact sensitive details before
                    sending text.
                  </span>
                </label>
              </>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="primary">
                Save AI Configuration
              </Button>
              {aiProvider !== "none" && <Button onClick={() => void handleTestAi()}>Test Connection</Button>}
              {inlineMsg(aiMsg)}
            </div>
          </form>

          {(aiProvider === "groq" || aiProvider === "gemini") && (
            <div className="mt-5 border-t border-border pt-5">
              <Field label="API key">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-[240px] flex-1">
                    <Input
                      type="password"
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      aria-label="API key"
                      placeholder={
                        hasActiveCloudKey
                          ? `•••••••••••• (${activeCloudProvider.toUpperCase()} key saved — enter new key to replace)`
                          : `Paste ${activeCloudProvider.toUpperCase()} API key...`
                      }
                      className="font-mono text-[13px]"
                    />
                  </div>
                  <Button onClick={() => void handleSaveApiKey()}>Save Key ({activeCloudProvider})</Button>
                  {hasActiveCloudKey && (
                    <Button variant="danger" onClick={() => void handleDeleteApiKey()}>
                      Remove Key
                    </Button>
                  )}
                </div>
              </Field>
            </div>
          )}
        </Card>
      </section>

      {/* Notifications & focus */}
      <section>
        <h2 className={sectionTitle}>Notifications &amp; Focus</h2>
        <Card>
          <CardHeader title="Focus Timer, Idle & Micro-Habit Nudges" description="Optional" />
          <form onSubmit={(e) => void handleSaveFocus(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Default Focus Duration (minutes)">
                <Input
                  type="number"
                  min={5}
                  max={180}
                  value={focusMinutes}
                  onChange={(e) => setFocusMinutes(Number(e.target.value))}
                />
              </Field>
              <Field label="Idle Auto-Pause Threshold (minutes, 0 = off)">
                <Input
                  type="number"
                  min={0}
                  max={60}
                  value={idleThresholdMinutes}
                  onChange={(e) => setIdleThresholdMinutes(Number(e.target.value))}
                />
              </Field>
            </div>

            <div className="divide-y divide-border rounded-control border border-border">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-fg">20-20-20 Eye Rest</div>
                  <div className="text-[13px] text-fg-muted">Gentle reminder every 20 minutes of focus</div>
                </div>
                <Switch checked={eyeRestEnabled} onCheckedChange={setEyeRestEnabled} />
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-fg">Hydration Reminder</div>
                  <div className="text-[13px] text-fg-muted">Subtle notification every 60 minutes of focus</div>
                </div>
                <Switch checked={waterReminderEnabled} onCheckedChange={setWaterReminderEnabled} />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Button type="submit" variant="primary">
                Save Focus Settings
              </Button>
              {inlineMsg(focusMsg)}
            </div>
          </form>
        </Card>
      </section>

      {/* Workday */}
      <section>
        <h2 className={sectionTitle}>Workday</h2>
        <Card>
          <CardHeader
            title="Workday Schedule & Cutoff"
            description="Logs created after midnight but before the cutoff hour remain attached to the current workday."
          />
          <form onSubmit={(e) => void handleSaveWorkday(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Work Start">
                <Input type="time" value={workStart} onChange={(e) => setWorkStart(e.target.value)} />
              </Field>
              <Field label="Work End">
                <Input type="time" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} />
              </Field>
              <Field label="Workday Cutoff">
                <Input type="time" value={cutoffHour} onChange={(e) => setCutoffHour(e.target.value)} />
              </Field>
              <Field label="Shutdown Reminder">
                <Input type="time" value={shutdownTime} onChange={(e) => setShutdownTime(e.target.value)} />
              </Field>
            </div>
            <div className="flex items-center gap-3">
              <Button type="submit" variant="primary">
                Save Schedule
              </Button>
              {inlineMsg(saveMsg)}
            </div>
          </form>
        </Card>
      </section>

      {/* Shortcuts & startup */}
      <section>
        <h2 className={sectionTitle}>Shortcuts &amp; Startup</h2>
        <Card>
          <CardHeader
            title="Quick-Capture Global Shortcut"
            actions={
              settings ? (
                settings.hotkeyStatus.registered ? (
                  <Badge tone="success">
                    <CheckCircle2 className="h-3 w-3" /> Active
                  </Badge>
                ) : (
                  <Badge tone="warning">
                    <AlertTriangle className="h-3 w-3" /> Conflict
                  </Badge>
                )
              ) : undefined
            }
          />

          <div className="flex flex-wrap gap-1" role="group" aria-label="Shortcut presets">
            {HOTKEY_PRESETS.map((preset) => (
              <FilterChip
                key={preset}
                active={settings?.hotkey === preset}
                onClick={() => void handleApplyHotkey(preset)}
                className="font-mono text-xs"
              >
                {preset}
              </FilterChip>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="w-56">
              <Input
                value={hotkeyInput}
                onChange={(e) => setHotkeyInput(e.target.value)}
                aria-label="Custom shortcut"
                className="font-mono text-[13px]"
              />
            </div>
            <Button onClick={() => void handleApplyHotkey(hotkeyInput)}>Apply Shortcut</Button>
            {inlineMsg(hotkeyMsg)}
          </div>

          <div className="mt-5 flex items-center justify-between gap-4 border-t border-border pt-5">
            <div>
              <div className="text-sm font-medium text-fg">Launch on Windows Startup</div>
              <div className="text-[13px] text-fg-muted">Stays ready in the System Tray</div>
            </div>
            <Switch checked={autostart} onCheckedChange={(next) => void handleToggleAutostart(next)} />
          </div>
        </Card>
      </section>

      {/* Data & backup */}
      <section>
        <h2 className={sectionTitle}>Data &amp; Backup</h2>
        <Card>
          <div className="flex items-center gap-2 text-sm font-medium text-fg">
            <Database className="h-4 w-4 text-success" />
            SQLite Local DB
          </div>
          <div className="mt-1 truncate font-mono text-xs text-fg-subtle">{health?.dbPath ?? "..."}</div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button icon={Download} onClick={() => void handleExportBackup()}>
              Backup Database (.db)
            </Button>
            <Button icon={Upload} onClick={() => void handlePickBackup()}>
              Restore Backup
            </Button>
            <Button icon={Bell} onClick={() => void handleTestNotification()}>
              Test Notification
            </Button>
          </div>
          {(backupMsg || notifyMsg) && <div className="mt-3">{inlineMsg(backupMsg ?? notifyMsg)}</div>}
        </Card>
      </section>
    </div>
  );
}
