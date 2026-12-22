import { errorText } from "../../lib/errorText";
import { Check, Pause, Play, Square } from "lucide-react";
import { Tooltip } from "../../components/ui";
import { cn } from "../../lib/cn";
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
      onError?.(errorText(err, "Couldn't update focus timer. Try again."));
    }
  };

  const pillAction =
    "rounded-full p-1 transition-colors hover:bg-hover outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const neutralAction = "text-fg-muted hover:text-fg";

  if (focus.status === "idle") {
    return (
      <button
        type="button"
        onClick={() => void handleAction(() => startFocus(null, focus.plannedMinutes))}
        className="inline-flex h-8 items-center gap-2 rounded-full bg-surface-2 px-3 text-[13px] text-fg-secondary transition-colors hover:bg-hover outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Play className="h-3.5 w-3.5 text-accent" />
        Focus
        <span className="font-mono text-xs font-semibold text-fg tabular-nums">{formatClock(focus.remainingSeconds)}</span>
      </button>
    );
  }

  const isRunning = focus.status === "running";
  const reasonLabel =
    focus.pauseReason === "sleep" ? "Sleep" : focus.pauseReason === "idle" ? "Idle" : "Paused";

  return (
    <div className="inline-flex h-8 items-center gap-2 rounded-full bg-surface-2 pr-1 pl-3 text-[13px]">
      <span
        className={cn("h-2 w-2 shrink-0 rounded-full", isRunning ? "animate-pulse bg-success" : "bg-warning")}
        aria-hidden
      />
      <span className="max-w-[140px] truncate text-fg">{focus.priorityTitle ?? (isRunning ? "Focus" : reasonLabel)}</span>
      <span className={cn("font-mono text-xs font-semibold tabular-nums", isRunning ? "text-success" : "text-warning")}>
        {formatClock(focus.remainingSeconds)}
      </span>

      <div className="flex items-center border-l border-border pl-1">
        {isRunning ? (
          <Tooltip content="Pause">
            <button type="button" aria-label="Pause" onClick={() => void handleAction(() => pauseFocus())} className={cn(pillAction, neutralAction)}>
              <Pause className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        ) : (
          <Tooltip content="Resume">
            <button
              type="button"
              aria-label="Resume"
              onClick={() => void handleAction(() => resumeFocus())}
              className={cn(pillAction, "text-warning")}
            >
              <Play className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        )}
        <Tooltip content="Complete session">
          <button
            type="button"
            aria-label="Complete session"
            onClick={() => void handleAction(() => stopFocus(true))}
            className={cn(pillAction, "text-success")}
          >
            <Check className="h-3.5 w-3.5" />
          </button>
        </Tooltip>
        <Tooltip content="Cancel session">
          <button
            type="button"
            aria-label="Cancel session"
            onClick={() => void handleAction(() => stopFocus(false))}
            className={cn(pillAction, "text-fg-muted hover:text-danger")}
          >
            <Square className="h-3 w-3" />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
