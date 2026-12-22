import { errorText } from "../../lib/errorText";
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
      onError?.(errorText(err, "Couldn't recover focus session. Try again."));
    }
  };

  return (
    <Dialog
      open
      dismissible={false}
      size="sm"
      title="Continue your last focus session?"
      description="WorkPulse closed before this session was finished."
      footer={
        <>
          <Button variant="ghost" onClick={() => void handleChoice("discard")} tone="danger">
            Discard
          </Button>
          <Button onClick={() => void handleChoice("complete")}>Mark as done</Button>
          <Button variant="primary" icon={RotateCcw} onClick={() => void handleChoice("resume")}>
            Continue
          </Button>
        </>
      }
    >
      <div className="rounded-control border border-border bg-bg p-3">
        <div className="text-sm font-medium text-fg">{recovery.priorityTitle ?? "Focus session"}</div>
        <div className="mt-1 font-mono text-xs text-fg-muted">
          {activeMins}m {activeSecs}s of {recovery.plannedMinutes}m
        </div>
      </div>
    </Dialog>
  );
}
