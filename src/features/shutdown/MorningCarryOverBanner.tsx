import { useState } from "react";
import { Archive, ArrowUpRight, StickyNote, Sunrise } from "lucide-react";
import { Button } from "../../components/ui";
import { errorText } from "../../lib/errorText";
import { readFlag, writeFlag } from "../../lib/storedFlag";
import { formatWorkdayLabel } from "../../lib/dates";
import { parkPriority, promotePriority } from "../../lib/tauri";
import type { MorningCarryOverPayload } from "../../lib/types";

/** Holds the workday whose note the user has already read. */
const DISMISSED_NOTE = "wp.dismissedNote";

interface MorningCarryOverBannerProps {
  carryOver: MorningCarryOverPayload;
  todayFull: boolean;
  onUpdated: () => void;
  onError: (msg: string) => void;
}

export function MorningCarryOverBanner({ carryOver, todayFull, onUpdated, onError }: MorningCarryOverBannerProps) {
  const [dismissedNote, setDismissedNote] = useState(() => readFlag(DISMISSED_NOTE));
  const { unfinishedPriorities: leftovers } = carryOver;
  const note = carryOver.note && carryOver.note.date !== dismissedNote ? carryOver.note : null;

  const run = async (action: () => Promise<unknown>, fallback: string) => {
    try {
      await action();
    } catch (err) {
      onError(errorText(err, fallback));
    }
    onUpdated();
  };

  const parkAll = async () => {
    for (const p of leftovers) await parkPriority(p.id);
  };

  const dismissNote = () => {
    if (!note) return;
    writeFlag(DISMISSED_NOTE, note.date);
    setDismissedNote(note.date);
  };

  if (!note && leftovers.length === 0) return null;

  return (
    <section className="space-y-4 rounded-card border border-accent/30 bg-accent-soft p-4">
      {note && (
        <div className="flex items-start gap-2">
          <StickyNote className="mt-[3px] h-4 w-4 shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-fg">Your note from {formatWorkdayLabel(note.date)}</div>
            <p className="mt-0.5 text-sm break-words whitespace-pre-wrap text-fg-secondary">{note.text}</p>
          </div>
          <Button size="sm" variant="ghost" onClick={dismissNote}>
            Got it
          </Button>
        </div>
      )}

      {leftovers.length > 0 && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium text-fg">
              <Sunrise className="h-4 w-4 text-accent" />
              Not finished yet
            </div>
            {leftovers.length > 1 && (
              <Button size="sm" variant="ghost" onClick={() => void run(parkAll, "Couldn't park priorities. Try again.")}>
                Move all to Parking Lot
              </Button>
            )}
          </div>

          <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto">
            {leftovers.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <div className="truncate text-fg">{p.title}</div>
                  <div className="text-xs text-fg-muted">From {formatWorkdayLabel(p.targetDate)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="primary"
                    icon={ArrowUpRight}
                    disabled={todayFull}
                    onClick={() => void run(() => promotePriority(p.id), "Couldn't move priority. Try again.")}
                  >
                    Move to Today
                  </Button>
                  <Button
                    size="sm"
                    icon={Archive}
                    onClick={() => void run(() => parkPriority(p.id), "Couldn't park priority. Try again.")}
                  >
                    Parking Lot
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {todayFull && (
            <p className="mt-2 text-[13px] text-fg-muted">
              Today already has 3 open priorities. Finish or park one to move these over.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
