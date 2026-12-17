import { RotateCcw } from "lucide-react";
import { Button, Dialog } from "../../components/ui";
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
    <Dialog
      open
      dismissible={false}
      size="sm"
      title="Recover previous focus session?"
      description="An unfinished focus session was found from before the app closed or restarted."
      footer={
        <>
          <Button variant="ghost" onClick={() => void handleChoice("discard")} className="hover:text-danger">
            Discard
          </Button>
          <Button onClick={() => void handleChoice("complete")}>Mark Complete</Button>
          <Button variant="primary" icon={RotateCcw} onClick={() => void handleChoice("resume")}>
            Resume Remaining
          </Button>
        </>
      }
    >
      <div className="rounded-control border border-border bg-bg p-3">
        <div className="text-sm font-medium text-fg">{recovery.priorityTitle ?? "General Focus Session"}</div>
        <div className="mt-1 font-mono text-xs text-fg-muted">
          Recorded time: {activeMins}m {activeSecs}s of {recovery.plannedMinutes}m target
        </div>
      </div>
    </Dialog>
  );
}
