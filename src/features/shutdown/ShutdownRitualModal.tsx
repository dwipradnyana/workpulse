import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Banner, Button, Dialog, Field, Input, Textarea } from "../../components/ui";
import { cn } from "../../lib/cn";
import { errorText } from "../../lib/errorText";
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
  const [doneIds, setDoneIds] = useState<number[]>([]);
  const [smallWin, setSmallWin] = useState("");
  const [reflection, setReflection] = useState("");
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getShutdownSummary(targetDate)
      .then((data) => {
        setSummary(data);
        if (data.existingReview) {
          setSmallWin(data.existingReview.smallWin);
          setReflection(data.existingReview.reflection);
        }
      })
      .catch((err) => {
        setError(errorText(err, "Failed to load workday summary"));
      });
  }, [targetDate]);

  const toggleDone = (id: number) => {
    setDoneIds((prev) =>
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
        doneIds,
      });

      const foundConflicts = res.obsidianReport?.conflicts ?? [];
      if (foundConflicts.length > 0) {
        setConflicts(foundConflicts);
        setSubmitting(false);
        return;
      }

      const syncInfo = res.obsidianError
        ? `. Saved, but the Obsidian sync failed: ${res.obsidianError}`
        : res.obsidianReport
          ? ` & synced to Obsidian (${res.obsidianReport.written} written)`
          : "";
      onCompleted(`Shutdown Ritual completed${syncInfo}. Have a restful evening!`);
      onClose();
    } catch (err) {
      setError(errorText(err, "Failed to complete Shutdown Ritual"));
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
      setError(errorText(err, "Failed to skip Shutdown Ritual"));
    } finally {
      setSubmitting(false);
    }
  };

  const metrics = [
    { value: summary ? `${summary.prioritiesDone + doneIds.length} / ${summary.prioritiesTotal}` : "—", label: "Priorities Done" },
    { value: summary ? `${summary.logsCount} logs` : "—", label: "Captured Today" },
    { value: summary ? `${summary.focusMinutesTotal} min` : "—", label: "Deep Focus" },
  ];

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      closeOnOutsideClick={false}
      closeOnEscape={false}
      size="md"
      title="End of Workday Ritual"
      description={<span className="font-mono">{summary?.workdayDate ?? targetDate ?? "Today"}</span>}
      footer={
        <div className="flex w-full items-center justify-between gap-2.5">
          <Button disabled={submitting} onClick={() => void handleSkip()}>
            Skip / Day Off
          </Button>
          <Button variant="primary" loading={submitting} onClick={() => void handleComplete()} className="flex-1">
            {submitting
              ? "Saving..."
              : summary?.obsidianSyncEnabled
                ? "Complete Shutdown & Sync Obsidian"
                : "Complete Shutdown"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <Banner tone="danger">{error}</Banner>}

        {conflicts.length > 0 && (
          <Banner
            tone="warning"
            action={
              <div className="flex gap-1.5">
                {onOpenObsidian && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      onClose();
                      onOpenObsidian();
                    }}
                  >
                    Open Obsidian Sync
                  </Button>
                )}
                <Button size="sm" onClick={onClose}>
                  Close
                </Button>
              </div>
            }
          >
            <div className="font-semibold text-fg">Obsidian file modified manually (SHA-256 mismatch)</div>
            <p className="mt-0.5 text-[13px]">
              Shutdown was saved in SQLite, but the Obsidian file was not overwritten automatically. Resolve the conflict in{" "}
              <strong className="font-semibold">Obsidian Sync</strong>.
            </p>
          </Banner>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {metrics.map((m) => (
            <div key={m.label} className="rounded-control bg-surface-2 p-3">
              <div className="font-serif text-xl leading-7 font-medium text-fg tabular-nums">{m.value}</div>
              <div className="text-xs text-fg-muted">{m.label}</div>
            </div>
          ))}
        </div>

        <div>
          <div className="text-[13px] font-medium text-fg-secondary">Not finished yet</div>
          {!summary || summary.unfinishedPriorities.length === 0 ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-success">
              <CheckCircle2 className="h-3.5 w-3.5" />
              All priorities for today are complete!
            </p>
          ) : (
            <>
              <p className="mt-0.5 text-[13px] text-fg-muted">
                Tick anything you did finish. The rest is offered again next time you start.
              </p>
              <ul className="mt-1.5 space-y-1">
                {summary.unfinishedPriorities.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-control border border-border px-3 py-2 text-sm hover:bg-hover">
                      <input
                        type="checkbox"
                        checked={doneIds.includes(p.id)}
                        onChange={() => toggleDone(p.id)}
                        className="h-3.5 w-3.5 shrink-0 accent-accent"
                      />
                      <span
                        className={cn("truncate", doneIds.includes(p.id) ? "text-fg-subtle line-through" : "text-fg")}
                      >
                        {p.title}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <Field label="Today's small win">
          <Input value={smallWin} onChange={(e) => setSmallWin(e.target.value)} placeholder="Write one small win from today..." />
        </Field>

        <Field label="Note for tomorrow" hint="You'll see this on Today next time you start.">
          <Textarea
            rows={2}
            autoGrow
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
            placeholder="e.g. Tomorrow at 09:00, continue testing staging DB..."
          />
        </Field>

        <div className="flex items-center justify-between gap-2 rounded-control bg-surface-2 px-3 py-2 text-xs">
          <span className="truncate font-mono text-fg-muted">
            Mirror: {summary?.obsidianTargetRelPath ?? "WorkPulse/Daily/..."}
          </span>
          <span className={summary?.obsidianSyncEnabled ? "shrink-0 text-success" : "shrink-0 text-fg-subtle"}>
            {summary?.obsidianSyncEnabled ? "✓ Auto-Sync Enabled" : "Obsidian Sync Off"}
          </span>
        </div>
      </div>
    </Dialog>
  );
}
