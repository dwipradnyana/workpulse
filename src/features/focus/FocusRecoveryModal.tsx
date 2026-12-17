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
      onError?.(err instanceof Error ? err.message : "Gagal memulihkan sesi fokus");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-[#2A303C] bg-[#171A21] p-5 shadow-2xl">
        <div className="flex items-center gap-2.5 text-amber-300">
          <Clock className="h-5 w-5" />
          <h2 className="text-sm font-semibold text-[#F3F4F6]">
            Pulihkan Sesi Fokus Sebelumnya?
          </h2>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[#9CA3AF]">
          Ditemukan sesi fokus yang terhenti saat aplikasi ditutup atau laptop restart.
        </p>

        <div className="mt-3 rounded-lg border border-[#252A34] bg-[#0F1115] p-3 text-xs">
          <div className="font-medium text-[#E5E7EB]">
            {recovery.priorityTitle ?? "Sesi Fokus Umum"}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#9CA3AF]">
            Waktu tercatat: {activeMins}m {activeSecs}s dari target {recovery.plannedMinutes}m
          </div>
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleChoice("discard")}
            className="rounded-lg border border-[#252A34] bg-[#0F1115] px-3 py-1.5 text-xs text-[#9CA3AF] hover:text-red-300"
          >
            Batalkan
          </button>
          <button
            type="button"
            onClick={() => void handleChoice("complete")}
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
          >
            Tandai Selesai
          </button>
          <button
            type="button"
            onClick={() => void handleChoice("resume")}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Lanjutkan Sisa Waktu
          </button>
        </div>
      </div>
    </div>
  );
}
