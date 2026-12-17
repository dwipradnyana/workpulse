import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  FileText,
  History,
  Moon,
  Settings,
  Sparkles,
  Zap,
} from "lucide-react";
import { AiAssistantView } from "../features/ai/AiAssistantView";
import { FocusPill } from "../features/focus/FocusPill";
import { FocusRecoveryModal } from "../features/focus/FocusRecoveryModal";
import { HistoryView } from "../features/history/HistoryView";
import { MeetingNotesView } from "../features/meetings/MeetingNotesView";
import { ObsidianSyncView } from "../features/obsidian/ObsidianSyncView";
import { SettingsView } from "../features/settings/SettingsView";
import { ShutdownRitualModal } from "../features/shutdown/ShutdownRitualModal";
import { TodayView } from "../features/today/TodayView";
import { getAiProviderLabel, isAiProviderReady } from "../lib/aiStatus";
import {
  consumeShutdownPrompt,
  getFocusState,
  getSettings,
  isTauriRuntime,
  subscribeDataChanged,
  subscribeFocusTick,
  subscribeShutdownPrompt,
  toggleQuickCapture,
} from "../lib/tauri";
import { formatWorkdayLabel } from "../lib/tags";
import type { AppSettings, CockpitTab, FocusSnapshot } from "../lib/types";

const NAV_ITEMS: { id: CockpitTab; label: string; icon: typeof Calendar }[] = [
  { id: "today", label: "Today Cockpit", icon: Calendar },
  { id: "ai", label: "AI Standup & Brag", icon: Sparkles },
  { id: "meetings", label: "Meeting Notes", icon: FileText },
  { id: "history", label: "History & Search", icon: History },
  { id: "obsidian", label: "Obsidian Sync", icon: BookOpen },
  { id: "settings", label: "Settings", icon: Settings },
];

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
  const [toastBanner, setToastBanner] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const loadSettings = () => {
    void getSettings().then((s) => {
      setSettings(s);
      setWorkdayDate(s.workdayDate);
    });
  };

  const loadFocus = () => {
    void getFocusState().then(setFocusState).catch(() => {});
  };

  useEffect(() => {
    loadSettings();
    loadFocus();

    void consumeShutdownPrompt().then((pendingDate) => {
      if (pendingDate) {
        setShutdownDate(pendingDate);
        setShutdownOpen(true);
      }
    });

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

    void subscribeShutdownPrompt((date) => {
      setShutdownDate(date || undefined);
      setShutdownOpen(true);
    }).then((fn) => {
      unlistenShutdown = fn;
    });

    return () => {
      unlistenData?.();
      unlistenFocus?.();
      unlistenShutdown?.();
    };
  }, []);

  const dateSubtitle = workdayDate
    ? formatWorkdayLabel(workdayDate)
    : new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "short",
      }).format(new Date());

  const aiReady = isAiProviderReady(settings);

  return (
    <div className="flex h-screen bg-[#0F1219] text-[#F1F5F9]">
      {/* Focus Recovery Modal */}
      {focusState.pendingRecovery && (
        <FocusRecoveryModal
          recovery={focusState.pendingRecovery}
          onResolved={loadFocus}
          onError={setBannerError}
        />
      )}

      {/* Shutdown Ritual Modal (matching FigCraft Screen 04) */}
      {shutdownOpen && (
        <ShutdownRitualModal
          targetDate={shutdownDate ?? (workdayDate || undefined)}
          onClose={() => setShutdownOpen(false)}
          onCompleted={(msg) => {
            setToastBanner(msg);
            window.setTimeout(() => setToastBanner(null), 5000);
          }}
          onOpenObsidian={() => setActiveTab("obsidian")}
        />
      )}

      {/* Left Sidebar (matching FigCraft WorkPulse.figcraft) */}
      <aside className="flex w-56 shrink-0 flex-col border-r border-[#262E40] bg-[#0B0D13] p-4">
        <div className="flex items-center gap-2.5 px-1 pb-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500 text-white shadow-sm">
            <Zap className="h-4 w-4" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-sm font-bold text-[#F1F5F9]">WorkPulse</span>
            <span className="font-mono text-[10px] text-[#64748B]">v1.1</span>
          </div>
        </div>

        <nav className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                  active
                    ? "border border-[#3B4666] bg-[#141824] text-[#F1F5F9]"
                    : "border border-transparent text-[#94A3B8] hover:bg-[#141824]/60 hover:text-[#F1F5F9]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? "text-indigo-400" : "text-[#64748B]"}`}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2.5 pt-4">
          <div className="rounded-lg border border-[#262E40] bg-[#141824] px-3 py-2 text-[11px]">
            <div className="flex items-center gap-1.5 text-[#CBD5E1]">
              <span
                className={`h-2 w-2 rounded-full ${
                  aiReady ? "bg-emerald-400" : "bg-[#64748B]"
                }`}
              />
              <span className="truncate">{getAiProviderLabel(settings)}</span>
            </div>
            <div className="mt-0.5 text-[10px] text-[#64748B]">
              {isTauriRuntime() ? "SQLite Local Active" : "Browser Preview"}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setShutdownDate(workdayDate || undefined);
              setShutdownOpen(true);
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
          >
            <Moon className="h-3.5 w-3.5" />
            End Workday Ritual
          </button>
        </div>
      </aside>

      {/* Right Main Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex items-center justify-between border-b border-[#262E40] bg-[#0F1219] px-6 py-3.5">
          <div>
            <h1 className="text-sm font-semibold capitalize text-[#F1F5F9]">{dateSubtitle}</h1>
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              Workday {settings?.workStart ?? "09:00"} – {settings?.workEnd ?? "17:30"} · Cutoff{" "}
              {settings?.workdayCutoffHour ?? "04:00"}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <FocusPill focus={focusState} onError={setBannerError} />

            <button
              type="button"
              onClick={() => void toggleQuickCapture()}
              className="flex items-center gap-1.5 rounded-lg border border-[#3B4666] bg-[#141824] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition hover:border-indigo-500/60 hover:bg-[#1B2130]"
            >
              <Zap className="h-3.5 w-3.5 text-indigo-400" />
              + Quick Capture
              <kbd className="ml-1 rounded bg-[#0B0D13] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8]">
                {settings?.hotkey ?? "Ctrl+Alt+Space"}
              </kbd>
            </button>
          </div>
        </header>

        {/* Hotkey Conflict Alert */}
        {settings && isTauriRuntime() && !settings.hotkeyStatus.registered && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-6 py-2 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                {settings.hotkeyStatus.error ??
                  `Shortcut ${settings.hotkey} bentrok dengan aplikasi lain.`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className="shrink-0 rounded border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20"
            >
              Ganti di Settings
            </button>
          </div>
        )}

        {toastBanner && (
          <div className="flex items-center justify-between border-b border-emerald-500/30 bg-emerald-500/10 px-6 py-2 text-xs text-emerald-200">
            <span>{toastBanner}</span>
            <button
              type="button"
              onClick={() => setToastBanner(null)}
              className="text-emerald-300 hover:text-white"
            >
              Tutup
            </button>
          </div>
        )}

        {bannerError && (
          <div className="flex items-center justify-between border-b border-red-500/30 bg-red-500/10 px-6 py-2 text-xs text-red-200">
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="text-red-300 hover:text-white"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Content */}
        <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-5xl">
            {activeTab === "today" && <TodayView onWorkdayDateChange={setWorkdayDate} />}

            {activeTab === "ai" && (
              <AiAssistantView
                settings={settings}
                onOpenSettings={() => setActiveTab("settings")}
              />
            )}

            {activeTab === "meetings" && (
              <MeetingNotesView
                settings={settings}
                onOpenSettings={() => setActiveTab("settings")}
              />
            )}

            {activeTab === "history" && <HistoryView />}

            {activeTab === "obsidian" && (
              <ObsidianSyncView settings={settings} onSettingsUpdated={setSettings} />
            )}

            {activeTab === "settings" && <SettingsView onSettingsUpdated={setSettings} />}
          </div>
        </main>
      </div>
    </div>
  );
}
