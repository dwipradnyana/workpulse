import { Button } from "../../components/ui";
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
    <section className="rounded-card border border-accent/30 bg-accent-soft p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-fg">
          <Sunrise className="h-4 w-4 text-accent" />
          <span>Morning Carry-Over — Unfinished priorities from {carryOver.previousDate}</span>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void handleDismissDay()}>
          Dismiss yesterday&apos;s review
        </Button>
      </div>

      <ul className="mt-3 space-y-1.5">
        {carryOver.unfinishedPriorities.map((p) => (
          <li
            key={p.id}
            className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface px-3 py-2 text-sm"
          >
            <span className="truncate text-fg">{p.title}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                size="sm"
                variant="primary"
                icon={ArrowUpRight}
                disabled={todayCount >= 3}
                onClick={() => void handlePromote(p.id)}
              >
                Move to Today
              </Button>
              <Button size="sm" icon={Archive} onClick={() => void handlePark(p.id)}>
                Park
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
