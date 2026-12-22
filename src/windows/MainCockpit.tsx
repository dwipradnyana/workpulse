import { useEffect, useState } from "react";
import { Zap } from "lucide-react";
import { AppShell } from "../components/shell/AppShell";
import { NAV_ITEMS, Sidebar } from "../components/shell/Sidebar";
import { TopBar } from "../components/shell/TopBar";
import { UndoToasts } from "../components/shell/UndoToasts";
import { useSidebar } from "../components/shell/useSidebar";
import { Banner, Button, Kbd, TooltipProvider } from "../components/ui";
import { AiAssistantView } from "../features/ai/AiAssistantView";
import { FocusPill } from "../features/focus/FocusPill";
import { FocusRecoveryModal } from "../features/focus/FocusRecoveryModal";
import { HistoryView } from "../features/history/HistoryView";
import { MeetingNotesView } from "../features/meetings/MeetingNotesView";
import { ObsidianSyncView } from "../features/obsidian/ObsidianSyncView";
import { SettingsView } from "../features/settings/SettingsView";
import { ShutdownRitualModal } from "../features/shutdown/ShutdownRitualModal";
import { TodayView } from "../features/today/TodayView";
import {
  consumeShutdownPrompt,
  getFocusState,
  getSettings,
  isTauriRuntime,
  subscribeDataChanged,
  subscribeFocusTick,
  subscribeShutdownPrompt,
  toggleQuickCapture,
  updateSettings,
} from "../lib/tauri";
import { formatWorkdayLabel } from "../lib/tags";
import { applyTheme } from "../lib/theme";
import type { AppSettings, CockpitTab, FocusSnapshot, ShutdownPrompt, ThemeMode } from "../lib/types";

const PAGE_DESCRIPTIONS: Record<Exclude<CockpitTab, "today">, string> = {
  ai: "Turn your logs into a standup or brag doc, or polish a message",
  meetings: "Summarize raw meeting notes into decisions and action items",
  history: "Search everything you've logged",
  obsidian: "Copy your workdays to your Obsidian vault",
  settings: "Appearance, AI provider, workday and data",
};

const WIDE_TABS: CockpitTab[] = ["today", "ai", "meetings"];

const INITIAL_FOCUS: FocusSnapshot = {
  sessionId: null,
  priorityId: null,
  priorityTitle: null,
  plannedMinutes: 45,
  accumulatedActiveSeconds: 0,
  remainingSeconds: 45 * 60,
  status: "idle",
  pauseReason: null,
  pendingRecovery: null,
};

export function MainCockpit() {
  const [activeTab, setActiveTab] = useState<CockpitTab>("today");
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [workdayDate, setWorkdayDate] = useState<string>("");
  const [focusState, setFocusState] = useState<FocusSnapshot>(INITIAL_FOCUS);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [shutdownDate, setShutdownDate] = useState<string | undefined>(undefined);
  const [reminderDate, setReminderDate] = useState<string | null>(null);
  const [toastBanner, setToastBanner] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const sidebar = useSidebar();

  const loadSettings = () => {
    void getSettings().then((s) => {
      setSettings(s);
      setWorkdayDate(s.workdayDate);
      applyTheme(s.theme);
    });
  };

  const loadFocus = () => {
    void getFocusState().then(setFocusState).catch(() => {});
  };

  useEffect(() => {
    loadSettings();
    loadFocus();

    const handlePrompt = ({ date, openNow }: ShutdownPrompt) => {
      if (openNow) {
        setReminderDate(null);
        setShutdownDate(date || undefined);
        setShutdownOpen(true);
      } else {
        setReminderDate(date);
      }
    };

    void consumeShutdownPrompt().then((prompt) => prompt && handlePrompt(prompt));

    let unlistenData: (() => void) | undefined;
    let unlistenFocus: (() => void) | undefined;
    let unlistenShutdown: (() => void) | undefined;

    void subscribeDataChanged((scope) => {
      if (scope === "settings" || scope === "all") {
        loadSettings();
      }
    }).then((fn) => {
      unlistenData = fn;
    });

    void subscribeFocusTick((snap) => {
      setFocusState(snap);
    }).then((fn) => {
      unlistenFocus = fn;
    });

    void subscribeShutdownPrompt((prompt) => {
      handlePrompt(prompt);
      // Handled here, so a reopened window doesn't show it again.
      void consumeShutdownPrompt();
    }).then((fn) => {
      unlistenShutdown = fn;
    });

    return () => {
      unlistenData?.();
      unlistenFocus?.();
      unlistenShutdown?.();
    };
  }, []);

  const handleThemeChange = async (next: ThemeMode) => {
    applyTheme(next);
    try {
      const updated = await updateSettings({ theme: next });
      setSettings(updated);
    } catch {
      // ignore transient error
    }
  };

  const currentTheme: ThemeMode = settings?.theme ?? "dark";

  const dateSubtitle = workdayDate
    ? formatWorkdayLabel(workdayDate)
    : new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        day: "numeric",
        month: "short",
      }).format(new Date());

  const openShutdown = () => {
    setShutdownDate(workdayDate || undefined);
    setShutdownOpen(true);
  };

  const pageTitle =
    activeTab === "today"
      ? dateSubtitle
      : activeTab === "settings"
        ? "Settings"
        : NAV_ITEMS.find((item) => item.id === activeTab)?.label;

  const pageSubtitle =
    activeTab === "today"
      ? `Workday ${settings?.workStart ?? "09:00"} – ${settings?.workEnd ?? "17:30"} · Cutoff ${
          settings?.workdayCutoffHour ?? "04:00"
        }`
      : PAGE_DESCRIPTIONS[activeTab];

  const banners = (
    <>
      {settings && isTauriRuntime() && !settings.hotkeyStatus.registered && (
        <Banner
          tone="warning"
          action={
            <Button size="sm" onClick={() => setActiveTab("settings")}>
              Change in Settings
            </Button>
          }
        >
          {settings.hotkeyStatus.error ?? `Shortcut ${settings.hotkey} conflicts with another app.`}
        </Banner>
      )}
      {/* Yesterday's reminder is no use today. */}
      {reminderDate && reminderDate === workdayDate && !shutdownOpen && (
        <Banner
          tone="info"
          action={
            <Button size="sm" onClick={openShutdown}>
              End my day
            </Button>
          }
          onDismiss={() => setReminderDate(null)}
        >
          Ready to wrap up your day? Review today and leave a note for tomorrow.
        </Banner>
      )}
      {toastBanner && (
        <Banner tone="success" onDismiss={() => setToastBanner(null)}>
          {toastBanner}
        </Banner>
      )}
      {bannerError && (
        <Banner tone="danger" onDismiss={() => setBannerError(null)}>
          {bannerError}
        </Banner>
      )}
    </>
  );

  return (
    <TooltipProvider>
      {focusState.pendingRecovery && (
        <FocusRecoveryModal
          recovery={focusState.pendingRecovery}
          onResolved={loadFocus}
          onError={setBannerError}
        />
      )}

      {shutdownOpen && (
        <ShutdownRitualModal
          targetDate={shutdownDate ?? (workdayDate || undefined)}
          onClose={() => setShutdownOpen(false)}
          onCompleted={(msg) => {
            setReminderDate(null);
            setToastBanner(msg);
            window.setTimeout(() => setToastBanner(null), 5000);
          }}
          onOpenObsidian={() => setActiveTab("obsidian")}
        />
      )}

      <AppShell
        pageKey={activeTab}
        wide={WIDE_TABS.includes(activeTab)}
        sidebar={
          <Sidebar
            collapsed={sidebar.collapsed}
            onToggle={sidebar.toggle}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            settings={settings}
            themeMode={currentTheme}
            onThemeChange={(mode) => void handleThemeChange(mode)}
            onEndWorkday={openShutdown}
          />
        }
        topBar={
          <TopBar
            title={pageTitle}
            subtitle={pageSubtitle}
            actions={
              <>
                <FocusPill focus={focusState} onError={setBannerError} />
                <Button icon={Zap} size="sm" onClick={() => void toggleQuickCapture()} className="[&>svg]:text-accent">
                  Quick Log
                  <Kbd className="ml-0.5">{settings?.hotkey ?? "Ctrl+Alt+Space"}</Kbd>
                </Button>
              </>
            }
          />
        }
        banners={banners}
      >
        {activeTab === "today" && (
          <TodayView
            onWorkdayDateChange={setWorkdayDate}
            focusActive={focusState.status !== "idle"}
            hotkey={settings?.hotkey ?? "Ctrl+Alt+Space"}
            onOpenSettings={() => setActiveTab("settings")}
          />
        )}

        {activeTab === "ai" && (
          <AiAssistantView settings={settings} onOpenSettings={() => setActiveTab("settings")} />
        )}

        {activeTab === "meetings" && (
          <MeetingNotesView settings={settings} onOpenSettings={() => setActiveTab("settings")} />
        )}

        {activeTab === "history" && <HistoryView />}

        {activeTab === "obsidian" && (
          <ObsidianSyncView settings={settings} onSettingsUpdated={setSettings} />
        )}

        {activeTab === "settings" && settings && <SettingsView settings={settings} onSettingsUpdated={setSettings} />}
      </AppShell>
      <UndoToasts />
    </TooltipProvider>
  );
}
