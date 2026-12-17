import { Clock, RotateCcw } from "lucide-react";
import { recoverInterruptedFocus } from "../../lib/tauri";
import type { FocusRecoveryInfo } from "../../lib/types";

interface FocusRecoveryModalProps {
  recovery: FocusRecoveryInfo;
  onResolved: () => void;
  onError?: (msg: string) => void;
}

export function FocusRecoveryModal({
  recovery,
  onResolved,
  onError,
}: FocusRecoveryModalProps) {
  const activeMins = Math.floor(recovery.accumulatedActiveSeconds / 60);
  const activeSecs = recovery.accumulatedActiveSeconds % 60;

  const handleChoice = async (action: "resume" | "complete" | "discard") => {
    try {
      await recoverInterruptedFocus(recovery.sessionId, action);
      onResolved();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Failed to recover focus session");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-[var(--wp-border-strong)] bg-[var(--wp-card)] p-5 shadow-2xl">
        <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-300">
          <Clock className="h-5 w-5" />
          <h2 className="text-sm font-semibold text-[var(--wp-text)]">
            Recover Previous Focus Session?
          </h2>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[var(--wp-muted)]">
          An unfinished focus session was found from before the app closed or restarted.
        </p>

        <div className="mt-3 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3 text-xs">
          <div className="font-medium text-[var(--wp-text)]">
            {recovery.priorityTitle ?? "General Focus Session"}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[var(--wp-muted)]">
            Recorded time: {activeMins}m {activeSecs}s of {recovery.plannedMinutes}m target
          </div>
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleChoice("discard")}
            className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-muted)] hover:text-red-500"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={() => void handleChoice("complete")}
            className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
          >
            Mark Complete
          </button>
          <button
            type="button"
            onClick={() => void handleChoice("resume")}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Resume Remaining
          </button>
        </div>
      </div>
    </div>
  );
}
