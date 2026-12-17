import { Archive, ArrowUpRight, Sunrise } from "lucide-react";
import { parkPriority, promotePriority, skipShutdown } from "../../lib/tauri";
import type { MorningCarryOverPayload } from "../../lib/types";

interface MorningCarryOverBannerProps {
  carryOver: MorningCarryOverPayload;
  todayCount: number;
  onUpdated: () => void;
  onError: (msg: string) => void;
}

export function MorningCarryOverBanner({
  carryOver,
  todayCount,
  onUpdated,
  onError,
}: MorningCarryOverBannerProps) {
  const handlePromote = async (id: number) => {
    try {
      await promotePriority(id);
      onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to promote priority");
    }
  };

  const handlePark = async (id: number) => {
    try {
      await parkPriority(id);
      onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to park priority");
    }
  };

  const handleDismissDay = async () => {
    try {
      await skipShutdown(carryOver.previousDate, "Resolved via Morning Carry-Over");
      onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to dismiss yesterday's reminder");
    }
  };

  return (
    <section className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-800 dark:text-indigo-200">
          <Sunrise className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
          <span>
            Morning Carry-Over — Unfinished priorities from {carryOver.previousDate}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleDismissDay()}
          className="text-[11px] text-indigo-600 hover:underline dark:text-indigo-300"
        >
          Dismiss yesterday&apos;s review
        </button>
      </div>

      <div className="mt-2.5 space-y-1.5">
        {carryOver.unfinishedPriorities.map((p) => (
          <div
            key={p.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-card)] px-3 py-2 text-xs"
          >
            <span className="truncate text-[var(--wp-text)]">{p.title}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={todayCount >= 3}
                onClick={() => void handlePromote(p.id)}
                className="flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-600 hover:bg-indigo-500/25 disabled:opacity-40 dark:text-indigo-300"
              >
                <ArrowUpRight className="h-3 w-3" />
                Move to Today
              </button>
              <button
                type="button"
                onClick={() => void handlePark(p.id)}
                className="flex items-center gap-1 rounded border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2 py-0.5 text-[11px] text-[var(--wp-muted)] hover:text-amber-500"
              >
                <Archive className="h-3 w-3" />
                Park
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
