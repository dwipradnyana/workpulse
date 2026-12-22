import { useEffect, useState, type ReactNode } from "react";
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
  SettingInput,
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
} from "../../lib/tauri";
import { unlinkAllDrafts } from "../../lib/editors";
import { errorText } from "../../lib/errorText";
import { chooseProvider, minutesBetween, time } from "../../lib/settingInput";
import { useSaveSettings } from "../../lib/useSaveSettings";
import { applyTheme } from "../../lib/theme";
import { undoToasts } from "../../lib/undoToasts";
import type { AiProviderKind, AppSettings, HealthStatus, SettingsPatch, ThemeMode } from "../../lib/types";

const HOTKEY_PRESETS = ["Ctrl+Alt+Space", "Alt+Shift+Space", "Ctrl+Shift+L"] as const;
const GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"] as const;
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"] as const;

const THEME_OPTIONS: { id: ThemeMode; label: string; icon: typeof Moon }[] = [
  { id: "dark", label: "Dark", icon: Moon },
  { id: "light", label: "Light", icon: Sun },
  { id: "system", label: "System", icon: Monitor },
];

type SectionId = "appearance" | "ai" | "focus" | "workday" | "shortcuts" | "data";
type Status = { section: SectionId; tone: "saved" | "info" | "error"; text: string };

/** A titled group that shows the result of its own changes, next to where they were made. */
function Section({
  id,
  title,
  status,
  children,
}: {
  id: SectionId;
  title: string;
  status: Status | null;
  children: ReactNode;
}) {
  const mine = status?.section === id ? status : null;
  return (
    <section>
      <div className="mb-3 flex items-center gap-2 text-[13px]">
        <h2 className="font-medium text-fg-muted">{title}</h2>
        <span role="status" className="text-success">
          {mine?.tone === "saved" && `✓ ${mine.text}`}
        </span>
      </div>
      {children}
      {/* Below the controls, so a message can't move a button away while it is being clicked. */}
      {mine && mine.tone !== "saved" && (
        <Banner reveal tone={mine.tone === "error" ? "danger" : "success"} className="mt-3 break-words">
          {mine.text}
        </Banner>
      )}
    </section>
  );
}

interface SettingsViewProps {
  settings: AppSettings;
  onSettingsUpdated: (settings: AppSettings) => void;
}

export function SettingsView({ settings, onSettingsUpdated }: SettingsViewProps) {
  const { save, settled } = useSaveSettings(settings, onSettingsUpdated);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [autostart, setAutostart] = useState(false);
  const [hotkeyInput, setHotkeyInput] = useState(settings.hotkey);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    void healthCheck().then(setHealth).catch(() => setHealth(null));
    void getAutostartEnabled().then(setAutostart).catch(() => {});
  }, []);

  useEffect(() => setHotkeyInput(settings.hotkey), [settings.hotkey]);

  /** Runs an action and shows its result, or its error, in the section it belongs to. */
  const run = async (section: SectionId, action: () => Promise<Omit<Status, "section"> | null>, fallback: string) => {
    setStatus(null);
    try {
      const result = await action();
      setStatus(result && { section, ...result });
    } catch (err) {
      setStatus({ section, tone: "error", text: errorText(err, fallback) });
    }
  };

  const change = (section: SectionId, patch: SettingsPatch) =>
    run(
      section,
      async () => {
        await save(patch);
        return { tone: "saved", text: "Saved" };
      },
      "Couldn't save that change. Try again.",
    );

  const { aiProvider } = settings;
  const cloudProvider = aiProvider === "groq" || aiProvider === "gemini" ? aiProvider : null;
  const cloudName = cloudProvider === "gemini" ? "Gemini" : "Groq";
  const hasCloudKey = cloudProvider === "gemini" ? settings.hasGeminiKey : settings.hasGroqKey;

  const handleSaveApiKey = () => {
    if (!cloudProvider || !apiKeyInput.trim()) return;
    void run(
      "ai",
      async () => {
        await settled();
        onSettingsUpdated(await saveAiApiKey(cloudProvider, apiKeyInput));
        setApiKeyInput("");
        return { tone: "info", text: `${cloudName} API key saved in Windows Credential Manager.` };
      },
      "Couldn't save the API key. Try again.",
    );
  };

  const handleDeleteApiKey = () => {
    if (!cloudProvider) return;
    void run(
      "ai",
      async () => {
        await settled();
        onSettingsUpdated(await deleteAiApiKey(cloudProvider));
        return { tone: "info", text: `${cloudName} API key removed.` };
      },
      "Couldn't remove the API key. Try again.",
    );
  };

  const [testing, setTesting] = useState(false);
  const handleTestAi = async () => {
    if (aiProvider === "none") return;
    setTesting(true);
    await run(
      "ai",
      async () => {
        await settled();
        return { tone: "info", text: await testAiConnection(aiProvider) };
      },
      "The AI connection didn't work. Check your settings and try again.",
    );
    setTesting(false);
  };

  const handleApplyHotkey = (shortcut: string) =>
    run(
      "shortcuts",
      async () => {
        const applied = await updateHotkey(shortcut);
        setHotkeyInput(applied.shortcut);
        onSettingsUpdated(await getSettings());
        return { tone: "saved", text: "Saved" };
      },
      "That shortcut can't be used. Try another one.",
    );

  const handleToggleAutostart = (next: boolean) =>
    run(
      "shortcuts",
      async () => {
        setAutostart(await setAutostartEnabled(next));
        return { tone: "saved", text: "Saved" };
      },
      "Couldn't change the startup setting. Try again.",
    );

  const handleTestNotification = () =>
    run(
      "data",
      async () => {
        await sendTestNotification();
        return { tone: "info", text: "Test notification sent." };
      },
      "Couldn't send the notification. Try again.",
    );

  const handleExportBackup = () =>
    run(
      "data",
      async () => {
        const path = await exportDbBackup();
        return path ? { tone: "info", text: `Backup saved to: ${path}` } : null;
      },
      "Couldn't save the backup. Try again.",
    );

  const handlePickBackup = () => {
    setRestoreError(null);
    return run(
      "data",
      async () => {
        setRestorePath(await pickDbBackup());
        return null;
      },
      "Couldn't open the backup file. Try again.",
    );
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
      setStatus({ section: "data", tone: "info", text: "Backup restored." });
      void healthCheck().then(setHealth).catch(() => {});
    } catch (err) {
      setRestoreError(errorText(err, "Couldn't restore the backup. Try again."));
    } finally {
      setRestoring(false);
    }
  };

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

      <p className="text-sm text-fg-muted">Changes are saved automatically.</p>

      {/* Appearance */}
      <Section id="appearance" title="Appearance" status={status}>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-fg">Theme</div>
              <p className="text-[13px] text-fg-muted">Choose dark or light, or follow Windows.</p>
            </div>
            <SegmentedControl
              ariaLabel="Theme"
              value={settings.theme}
              onChange={(next) => {
                applyTheme(next);
                void change("appearance", { theme: next });
              }}
              options={THEME_OPTIONS.map(({ id, label, icon }) => ({ value: id, label, icon }))}
            />
          </div>
        </Card>
      </Section>

      {/* AI provider */}
      <Section id="ai" title="AI" status={status}>
        <Card>
          <CardHeader
            title="AI provider and privacy"
            actions={
              <>
                <Badge tone={settings.hasGroqKey ? "success" : "neutral"}>
                  Groq key: {settings.hasGroqKey ? "saved" : "none"}
                </Badge>
                <Badge tone={settings.hasGeminiKey ? "success" : "neutral"}>
                  Gemini key: {settings.hasGeminiKey ? "saved" : "none"}
                </Badge>
              </>
            }
          />

          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Provider">
                <Select value={aiProvider} onChange={(e) => void change("ai", chooseProvider(e.target.value as AiProviderKind))}>
                  <option value="none">Off (summaries without AI)</option>
                  <option value="groq">Groq (cloud, recommended · needs your free API key)</option>
                  <option value="gemini">Google Gemini (cloud · needs your free API key)</option>
                  <option value="ollama">Ollama (on this PC · 16 GB RAM recommended)</option>
                </Select>
              </Field>

              {aiProvider === "groq" && (
                <Field label="Groq model">
                  <Select value={settings.groqModel} onChange={(e) => void change("ai", { groqModel: e.target.value })} className="font-mono text-[13px]">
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
                  <Select value={settings.geminiModel} onChange={(e) => void change("ai", { geminiModel: e.target.value })} className="font-mono text-[13px]">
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
                  <SettingInput
                    value={settings.ollamaModel}
                    onSave={(value) => void change("ai", { ollamaModel: value })}
                    placeholder="qwen2.5:3b"
                    className="font-mono text-[13px]"
                  />
                </Field>
              )}
            </div>

            {aiProvider === "ollama" && (
              <>
                <Field label="Ollama address">
                  <SettingInput
                    value={settings.ollamaUrl}
                    onSave={(value) => void change("ai", { ollamaUrl: value })}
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

            {cloudProvider && (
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
                    checked={settings.aiPrivacyAcknowledged}
                    onChange={(e) => void change("ai", { aiPrivacyAcknowledged: e.target.checked })}
                    className="mt-1 h-3.5 w-3.5 shrink-0 accent-accent"
                  />
                  <span>
                    I understand this cloud provider&apos;s privacy terms and will remove sensitive details before
                    sending text.
                  </span>
                </label>
              </>
            )}

            {cloudProvider && !(settings.aiPrivacyAcknowledged && hasCloudKey) && (
              <p className="text-[13px] text-warning">
                {settings.aiPrivacyAcknowledged
                  ? `AI stays off until you add your ${cloudName} API key.`
                  : "AI stays off until you tick this box."}
              </p>
            )}

            {aiProvider !== "none" && (
              <Button loading={testing} onClick={() => void handleTestAi()}>
                {testing ? "Testing..." : "Test connection"}
              </Button>
            )}
          </div>

          {cloudProvider && (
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
                        hasCloudKey
                          ? `•••••••••••• (${cloudName} key saved — enter a new one to replace it)`
                          : `Paste your ${cloudName} API key...`
                      }
                      className="font-mono text-[13px]"
                    />
                  </div>
                  <Button onClick={handleSaveApiKey}>Save key</Button>
                  {hasCloudKey && (
                    <Button variant="danger" onClick={handleDeleteApiKey}>
                      Remove key
                    </Button>
                  )}
                </div>
              </Field>
            </div>
          )}
        </Card>
      </Section>

      {/* Notifications & focus */}
      <Section id="focus" title="Notifications & Focus" status={status}>
        <Card>
          <CardHeader title="Focus timer and break reminders" />
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Focus length (minutes)">
                <SettingInput
                  type="number"
                  min={5}
                  max={180}
                  value={String(settings.focusMinutes)}
                  parse={minutesBetween(5, 180)}
                  onSave={(value) => void change("focus", { focusMinutes: Number(value) })}
                />
              </Field>
              <Field label="Pause after no activity (minutes, 0 = never)">
                <SettingInput
                  type="number"
                  min={0}
                  max={60}
                  value={String(settings.idleThresholdMinutes)}
                  parse={minutesBetween(0, 60)}
                  onSave={(value) => void change("focus", { idleThresholdMinutes: Number(value) })}
                />
              </Field>
            </div>

            <div className="divide-y divide-border rounded-control border border-border">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-fg">Eye rest</div>
                  <div className="text-[13px] text-fg-muted">Every 20 minutes of focus, look away for 20 seconds</div>
                </div>
                <Switch checked={settings.eyeRestEnabled} onCheckedChange={(next) => void change("focus", { eyeRestEnabled: next })} />
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-sm font-medium text-fg">Water reminder</div>
                  <div className="text-[13px] text-fg-muted">Every 60 minutes of focus</div>
                </div>
                <Switch checked={settings.waterReminderEnabled} onCheckedChange={(next) => void change("focus", { waterReminderEnabled: next })} />
              </div>
            </div>

          </div>
        </Card>
      </Section>

      {/* Workday */}
      <Section id="workday" title="Workday" status={status}>
        <Card>
          <CardHeader
            title="Workday schedule"
            description="Working late? Logs before the cutoff time still count towards the previous day."
          />
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Start">
                <SettingInput type="time" value={settings.workStart} parse={time} onSave={(value) => void change("workday", { workStart: value })} />
              </Field>
              <Field label="End">
                <SettingInput type="time" value={settings.workEnd} parse={time} onSave={(value) => void change("workday", { workEnd: value })} />
              </Field>
              <Field label="New day starts at (cutoff)">
                <SettingInput type="time" value={settings.workdayCutoffHour} parse={time} onSave={(value) => void change("workday", { workdayCutoffHour: value })} />
              </Field>
              <Field label="End-of-day reminder">
                <SettingInput type="time" value={settings.shutdownReminderTime} parse={time} onSave={(value) => void change("workday", { shutdownReminderTime: value })} />
              </Field>
            </div>
        </Card>
      </Section>

      {/* Shortcuts & startup */}
      <Section id="shortcuts" title="Shortcuts & Startup" status={status}>
        <Card>
          <CardHeader
            title="Quick Log shortcut"
            actions={
                settings.hotkeyStatus.registered ? (
                  <Badge tone="success">
                    <CheckCircle2 className="h-3 w-3" /> Active
                  </Badge>
                ) : (
                  <Badge tone="warning">
                    <AlertTriangle className="h-3 w-3" /> Not working
                  </Badge>
                )
            }
          />

          <div className="flex flex-wrap gap-1" role="group" aria-label="Shortcut presets">
            {HOTKEY_PRESETS.map((preset) => (
              <FilterChip
                key={preset}
                active={settings.hotkey === preset}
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
          </div>

          <div className="mt-5 flex items-center justify-between gap-4 border-t border-border pt-5">
            <div>
              <div className="text-sm font-medium text-fg">Start with Windows</div>
              <div className="text-[13px] text-fg-muted">WorkPulse waits in the system tray</div>
            </div>
            <Switch checked={autostart} onCheckedChange={(next) => void handleToggleAutostart(next)} />
          </div>
        </Card>
      </Section>

      {/* Data & backup */}
      <Section id="data" title="Data & Backup" status={status}>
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
        </Card>
      </Section>
    </div>
  );
}
