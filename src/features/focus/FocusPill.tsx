import { Check, Pause, Play, Square } from "lucide-react";
import { pauseFocus, resumeFocus, startFocus, stopFocus } from "../../lib/tauri";
import type { FocusSnapshot } from "../../lib/types";

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface FocusPillProps {
  focus: FocusSnapshot;
  onError?: (msg: string) => void;
}

export function FocusPill({ focus, onError }: FocusPillProps) {
  const handleAction = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Failed to update focus timer");
    }
  };

  if (focus.status === "idle") {
    return (
      <button
        type="button"
        onClick={() => void handleAction(() => startFocus(null, focus.plannedMinutes))}
        className="flex items-center gap-2 rounded-full border border-indigo-500/35 bg-indigo-500/10 px-3 py-1.5 text-xs transition hover:bg-indigo-500/20"
      >
        <Play className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
        <span className="text-[var(--wp-text-secondary)]">Focus</span>
        <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
          {formatClock(focus.remainingSeconds)}
        </span>
      </button>
    );
  }

  const isRunning = focus.status === "running";
  const reasonLabel =
    focus.pauseReason === "sleep"
      ? "Sleep"
      : focus.pauseReason === "idle"
      ? "Idle"
      : "Paused";

  return (
    <div
      className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${
        isRunning
          ? "border-emerald-500/40 bg-emerald-500/10"
          : "border-amber-500/40 bg-amber-500/10"
      }`}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          isRunning ? "animate-pulse bg-emerald-500 dark:bg-emerald-400" : "bg-amber-500 dark:bg-amber-400"
        }`}
      />
      <span className="max-w-[140px] truncate text-[var(--wp-text)]">
        {focus.priorityTitle ?? (isRunning ? "Focus" : reasonLabel)}
      </span>
      <span
        className={`font-mono font-semibold ${
          isRunning
            ? "text-emerald-700 dark:text-emerald-300"
            : "text-amber-700 dark:text-amber-300"
        }`}
      >
        {formatClock(focus.remainingSeconds)}
      </span>

      <div className="ml-1 flex items-center gap-1 border-l border-[var(--wp-border)] pl-1.5">
        {isRunning ? (
          <button
            type="button"
            title="Pause"
            onClick={() => void handleAction(() => pauseFocus())}
            className="rounded p-0.5 text-[var(--wp-text-secondary)] hover:bg-[var(--wp-hover)] hover:text-[var(--wp-text)]"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            title="Resume"
            onClick={() => void handleAction(() => resumeFocus())}
            className="rounded p-0.5 text-amber-600 hover:bg-[var(--wp-hover)] dark:text-amber-300"
          >
            <Play className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          title="Complete session"
          onClick={() => void handleAction(() => stopFocus(true))}
          className="rounded p-0.5 text-emerald-600 hover:bg-[var(--wp-hover)] dark:text-emerald-400"
        >
          <Check className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Cancel session"
          onClick={() => void handleAction(() => stopFocus(false))}
          className="rounded p-0.5 text-[var(--wp-muted)] hover:bg-[var(--wp-hover)] hover:text-red-500"
        >
          <Square className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
