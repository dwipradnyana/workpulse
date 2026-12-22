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
      setError(errorText(err, "Couldn't save theme. Try again."));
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
      setSaveMsg("Schedule saved.");
    } catch (err) {
      setError(errorText(err, "Couldn't save settings. Try again."));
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
      setFocusMsg("Focus settings saved.");
    } catch (err) {
      setError(errorText(err, "Couldn't save focus settings. Try again."));
    }
  };

  const handleSaveAiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAiMsg(null);
    if ((aiProvider === "groq" || aiProvider === "gemini") && !aiPrivacyAck) {
      setError("Tick the privacy notice before turning on a cloud AI provider.");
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
      setAiMsg("AI settings saved.");
    } catch (err) {
      setError(errorText(err, "Couldn't save the AI settings. Try again."));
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
        `${activeCloudProvider.toUpperCase()} API key saved in Windows Credential Manager.`
      );
    } catch (err) {
      setError(errorText(err, "Couldn't save API key. Try again."));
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
      setError(errorText(err, "Couldn't remove API key. Try again."));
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
      setError(errorText(err, "The AI connection didn't work. Check your settings and try again."));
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
      setError(errorText(err, "That shortcut can't be used. Try another one."));
    }
  };

  const handleTestNotification = async () => {
    setNotifyMsg(null);
    try {
      await sendTestNotification();
      setNotifyMsg("Test notification sent.");
    } catch (err) {
      setNotifyMsg(errorText(err, "Couldn't send notification. Try again."));
    }
  };

  const handleToggleAutostart = async (next: boolean) => {
    setError(null);
    try {
      const actual = await setAutostartEnabled(next);
      setAutostart(actual);
      setSaveMsg(actual ? "WorkPulse will start with Windows." : "WorkPulse won't start with Windows.");
    } catch (err) {
      setError(errorText(err, "Couldn't change the startup setting. Try again."));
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
      setError(errorText(err, "Couldn't save the backup. Try again."));
    }
  };

  const handlePickBackup = async () => {
    setError(null);
    setBackupMsg(null);
    setRestoreError(null);
    try {
      setRestorePath(await pickDbBackup());
    } catch (err) {
      setError(errorText(err, "Couldn't open the backup file. Try again."));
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
      setBackupMsg("Backup restored.");
      void healthCheck().then(setHealth).catch(() => {});
    } catch (err) {
      setRestoreError(errorText(err, "Couldn't restore the backup. Try again."));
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
              <p className="text-[13px] text-fg-muted">Choose dark or light, or follow Windows.</p>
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
        <h2 className={sectionTitle}>AI</h2>
        <Card>
          <CardHeader
            title="AI provider and privacy"
            actions={
              <>
                <Badge tone={settings?.hasGroqKey ? "success" : "neutral"}>
                  Groq key: {settings?.hasGroqKey ? "saved" : "none"}
                </Badge>
                <Badge tone={settings?.hasGeminiKey ? "success" : "neutral"}>
                  Gemini key: {settings?.hasGeminiKey ? "saved" : "none"}
                </Badge>
              </>
            }
          />

          <form onSubmit={(e) => void handleSaveAiConfig(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Provider">
                <Select value={aiProvider} onChange={(e) => setAiProvider(e.target.value as AiProviderKind)}>
                  <option value="none">Off (summaries without AI)</option>
                  <option value="groq">Groq (cloud, recommended · needs your free API key)</option>
                  <option value="gemini">Google Gemini (cloud · needs your free API key)</option>
                  <option value="ollama">Ollama (on this PC · 16 GB RAM recommended)</option>
                </Select>
              </Field>

              {aiProvider === "groq" && (
                <Field label="Groq model">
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
                <Field label="Gemini model">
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
                <Field label="Ollama model">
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
                <Field label="Ollama address">
                  <Input
                    value={ollamaUrl}
                    onChange={(e) => setOllamaUrl(e.target.value)}
                    placeholder="http://localhost:11434"
                    className="font-mono text-[13px]"
                  />
                </Field>
                <Banner tone="success">
                  <strong className="font-semibold">Private:</strong> with Ollama on this PC, your text never leaves it. Small (3B)
                  models use about 2.5–4 GB of RAM while running.
                </Banner>
              </>
            )}

            {(aiProvider === "groq" || aiProvider === "gemini") && (
              <>
                <Banner tone="warning">
                  <div className="font-semibold text-fg">
                    Before you send work data ({aiProvider === "gemini" ? "Gemini free tier" : "Groq free tier"})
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
                    I understand this cloud provider&apos;s privacy terms and will remove sensitive details before
                    sending text.
                  </span>
                </label>
              </>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="primary">
                Save AI settings
              </Button>
              {aiProvider !== "none" && <Button onClick={() => void handleTestAi()}>Test connection</Button>}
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
                  <Button onClick={() => void handleSaveApiKey()}>Save key</Button>
                  {hasActiveCloudKey && (
                    <Button variant="danger" onClick={() => void handleDeleteApiKey()}>
                      Remove key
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
          <CardHeader title="Focus timer and break reminders" />
          <form onSubmit={(e) => void handleSaveFocus(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Focus length (minutes)">
                <Input
                  type="number"
                  min={5}
                  max={180}
                  value={focusMinutes}
                  onChange={(e) => setFocusMinutes(Number(e.target.value))}
                />
              </Field>
              <Field label="Pause after no activity (minutes, 0 = never)">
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
                  <div className="text-sm font-medium text-fg">Eye rest</div>
                  <div className="text-[13px] text-fg-muted">Every 20 minutes of focus, look away for 20 seconds</div>
                </div>
                <Switch checked={eyeRestEnabled} onCheckedChange={setEyeRestEnabled} />
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-fg">Water reminder</div>
                  <div className="text-[13px] text-fg-muted">Every 60 minutes of focus</div>
                </div>
                <Switch checked={waterReminderEnabled} onCheckedChange={setWaterReminderEnabled} />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Button type="submit" variant="primary">
                Save focus settings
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
            title="Workday schedule"
            description="Working late? Logs before the cutoff time still count towards the previous day."
          />
          <form onSubmit={(e) => void handleSaveWorkday(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Start">
                <Input type="time" value={workStart} onChange={(e) => setWorkStart(e.target.value)} />
              </Field>
              <Field label="End">
                <Input type="time" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} />
              </Field>
              <Field label="New day starts at (cutoff)">
                <Input type="time" value={cutoffHour} onChange={(e) => setCutoffHour(e.target.value)} />
              </Field>
              <Field label="End-of-day reminder">
                <Input type="time" value={shutdownTime} onChange={(e) => setShutdownTime(e.target.value)} />
              </Field>
            </div>
            <div className="flex items-center gap-3">
              <Button type="submit" variant="primary">
                Save schedule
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
            title="Quick Log shortcut"
            actions={
              settings ? (
                settings.hotkeyStatus.registered ? (
                  <Badge tone="success">
                    <CheckCircle2 className="h-3 w-3" /> Active
                  </Badge>
                ) : (
                  <Badge tone="warning">
                    <AlertTriangle className="h-3 w-3" /> Not working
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
            <Button onClick={() => void handleApplyHotkey(hotkeyInput)}>Apply shortcut</Button>
            {inlineMsg(hotkeyMsg)}
          </div>

          <div className="mt-5 flex items-center justify-between gap-4 border-t border-border pt-5">
            <div>
              <div className="text-sm font-medium text-fg">Start with Windows</div>
              <div className="text-[13px] text-fg-muted">WorkPulse waits in the system tray</div>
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
            Your data is stored on this PC
          </div>
          <div className="mt-1 truncate font-mono text-xs text-fg-subtle">{health?.dbPath ?? "..."}</div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button icon={Download} onClick={() => void handleExportBackup()}>
              Back up data
            </Button>
            <Button icon={Upload} onClick={() => void handlePickBackup()}>
              Restore backup
            </Button>
            <Button icon={Bell} onClick={() => void handleTestNotification()}>
              Test notification
            </Button>
          </div>
          {(backupMsg || notifyMsg) && <div className="mt-3">{inlineMsg(backupMsg ?? notifyMsg)}</div>}
        </Card>
      </section>
    </div>
  );
}
