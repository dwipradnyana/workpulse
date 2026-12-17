import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Moon, X } from "lucide-react";
import {
  completeShutdown,
  getShutdownSummary,
  skipShutdown,
} from "../../lib/tauri";
import type { ShutdownSummary, SyncConflict } from "../../lib/types";

interface ShutdownRitualModalProps {
  targetDate?: string;
  onClose: () => void;
  onCompleted: (msg: string) => void;
  onOpenObsidian?: () => void;
}

export function ShutdownRitualModal({
  targetDate,
  onClose,
  onCompleted,
  onOpenObsidian,
}: ShutdownRitualModalProps) {
  const [summary, setSummary] = useState<ShutdownSummary | null>(null);
  const [parkIds, setParkIds] = useState<number[]>([]);
  const [smallWin, setSmallWin] = useState("");
  const [reflection, setReflection] = useState("");
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getShutdownSummary(targetDate)
      .then((data) => {
        setSummary(data);
        setParkIds(data.unfinishedPriorities.map((p) => p.id));
        if (data.existingReview) {
          setSmallWin(data.existingReview.smallWin);
          setReflection(data.existingReview.reflection);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load workday summary");
      });
  }, [targetDate]);

  const togglePark = (id: number) => {
    setParkIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleComplete = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await completeShutdown({
        date: summary?.workdayDate,
        smallWin,
        reflection,
        parkIds,
      });

      const foundConflicts = res.obsidianReport?.conflicts ?? [];
      if (foundConflicts.length > 0) {
        setConflicts(foundConflicts);
        setSubmitting(false);
        return;
      }

      const syncInfo = res.obsidianReport
        ? ` & synced to Obsidian (${res.obsidianReport.written} written)`
        : "";
      onCompleted(`Shutdown Ritual completed${syncInfo}. Have a restful evening!`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete Shutdown Ritual");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await skipShutdown(summary?.workdayDate, "Skipped / Day Off");
      onCompleted("Shutdown Ritual skipped for today.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to skip Shutdown Ritual");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-[560px] rounded-2xl border border-[var(--wp-border-strong)] bg-[var(--wp-card)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--wp-text)]">
              <Moon className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
              End of Workday Ritual
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-[var(--wp-muted)]">
              {summary?.workdayDate ?? targetDate ?? "Today"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--wp-subtle)] hover:bg-[var(--wp-hover)] hover:text-[var(--wp-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {conflicts.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-500 dark:text-amber-400" />
              Obsidian file modified manually (SHA-256 mismatch)
            </div>
            <p className="mt-1 text-[11px]">
              Shutdown was saved in SQLite, but the Obsidian file was not overwritten
              automatically. Resolve the conflict in <strong>Obsidian Sync</strong>.
            </p>
            <div className="mt-2 flex gap-2">
              {onOpenObsidian && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenObsidian();
                  }}
                  className="rounded bg-amber-500 px-2.5 py-1 text-[11px] font-medium text-white"
                >
                  Open Obsidian Sync
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-amber-500/40 px-2.5 py-1 text-[11px]"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* 3 Metric Cards */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
            <div className="text-base font-bold text-[var(--wp-text)]">
              {summary ? `${summary.prioritiesDone} / ${summary.prioritiesTotal}` : "—"}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--wp-muted)]">Priorities Done</div>
          </div>
          <div className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
            <div className="text-base font-bold text-[var(--wp-text)]">
              {summary ? `${summary.logsCount} logs` : "—"}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--wp-muted)]">Captured Today</div>
          </div>
          <div className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
            <div className="text-base font-bold text-[var(--wp-text)]">
              {summary ? `${summary.focusMinutesTotal} min` : "—"}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--wp-muted)]">Deep Focus</div>
          </div>
        </div>

        {/* Unfinished Priorities */}
        <div className="mt-4 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--wp-muted)]">
            Unfinished Priority (Carry-Over)
          </div>
          {!summary || summary.unfinishedPriorities.length === 0 ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              All priorities for today are complete!
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {summary.unfinishedPriorities.map((p) => (
                <label
                  key={p.id}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded border border-[var(--wp-border)] bg-[var(--wp-card)] px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate text-[var(--wp-text)]">{p.title}</span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-indigo-600 dark:text-indigo-300">
                    <input
                      type="checkbox"
                      checked={parkIds.includes(p.id)}
                      onChange={() => togglePark(p.id)}
                      className="accent-indigo-500"
                    />
                    Park for tomorrow
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Today's Small Win */}
        <div className="mt-3 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Today&apos;s Small Win
          </div>
          <input
            type="text"
            value={smallWin}
            onChange={(e) => setSmallWin(e.target.value)}
            placeholder="Write one small win from today..."
            className="mt-1.5 w-full bg-transparent text-xs text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:outline-none"
          />
        </div>

        {/* Quick Reflection */}
        <div className="mt-3 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--wp-muted)]">
            Quick Reflection / Note for Tomorrow Morning
          </div>
          <textarea
            rows={2}
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
            placeholder="e.g. Tomorrow at 09:00, continue testing staging DB..."
            className="mt-1.5 w-full resize-none bg-transparent text-xs text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:outline-none"
          />
        </div>

        {/* Obsidian Mirror Indicator */}
        <div className="mt-3 flex items-center justify-between rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-2 text-[11px]">
          <span className="font-mono text-[var(--wp-muted)]">
            Mirror: {summary?.obsidianTargetRelPath ?? "WorkPulse/Daily/..."}
          </span>
          <span
            className={
              summary?.obsidianSyncEnabled
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-[var(--wp-subtle)]"
            }
          >
            {summary?.obsidianSyncEnabled ? "✓ Auto-Sync Enabled" : "Obsidian Sync Off"}
          </span>
        </div>

        {/* Actions */}
        <div className="mt-4 flex items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSkip()}
            className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-4 py-2 text-xs font-medium text-[var(--wp-text-secondary)] hover:bg-[var(--wp-hover)] disabled:opacity-40"
          >
            Skip / Day Off
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleComplete()}
            className="flex-1 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-40"
          >
            {submitting
              ? "Saving..."
              : summary?.obsidianSyncEnabled
              ? "Complete Shutdown & Sync Obsidian"
              : "Complete Shutdown"}
          </button>
        </div>
      </div>
    </div>
  );
}
