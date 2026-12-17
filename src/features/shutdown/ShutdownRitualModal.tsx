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
        setError(err instanceof Error ? err.message : "Gagal memuat ringkasan hari ini");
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
        ? ` & tersinkron ke Obsidian (${res.obsidianReport.written} ditulis)`
        : "";
      onCompleted(`Shutdown Ritual selesai${syncInfo}. Selamat beristirahat!`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyelesaikan Shutdown Ritual");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await skipShutdown(summary?.workdayDate, "Skipped / Cuti / Libur");
      onCompleted("Shutdown Ritual dilewati untuk hari ini.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal skip Shutdown Ritual");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-[560px] rounded-2xl border border-[#2D374E] bg-[#141824] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#F1F5F9]">
              <Moon className="h-4 w-4 text-indigo-400" />
              End of Workday Ritual
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-[#94A3B8]">
              {summary?.workdayDate ?? targetDate ?? "Hari Ini"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#64748B] hover:bg-[#0F1219] hover:text-[#F1F5F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {conflicts.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              File Obsidian berubah manual (SHA-256 mismatch)
            </div>
            <p className="mt-1 text-[11px]">
              Shutdown tersimpan di SQLite, namun file Obsidian tidak ditimpa otomatis. Selesaikan
              konflik di tab <strong>Obsidian Sync</strong>.
            </p>
            <div className="mt-2 flex gap-2">
              {onOpenObsidian && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenObsidian();
                  }}
                  className="rounded bg-amber-500 px-2.5 py-1 text-[11px] font-medium text-[#0F1219]"
                >
                  Buka Obsidian Sync
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-amber-400/40 px-2.5 py-1 text-[11px]"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {/* 3 Metric Cards */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
            <div className="text-base font-bold text-[#F1F5F9]">
              {summary ? `${summary.prioritiesDone} / ${summary.prioritiesTotal}` : "—"}
            </div>
            <div className="mt-0.5 text-[11px] text-[#94A3B8]">Priorities Done</div>
          </div>
          <div className="rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
            <div className="text-base font-bold text-[#F1F5F9]">
              {summary ? `${summary.logsCount} logs` : "—"}
            </div>
            <div className="mt-0.5 text-[11px] text-[#94A3B8]">Captured Today</div>
          </div>
          <div className="rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
            <div className="text-base font-bold text-[#F1F5F9]">
              {summary ? `${summary.focusMinutesTotal} min` : "—"}
            </div>
            <div className="mt-0.5 text-[11px] text-[#94A3B8]">Deep Focus</div>
          </div>
        </div>

        {/* Unfinished Priorities */}
        <div className="mt-4 rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
            Unfinished Priority (Carry-Over)
          </div>
          {!summary || summary.unfinishedPriorities.length === 0 ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Semua prioritas hari ini selesai!
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {summary.unfinishedPriorities.map((p) => (
                <label
                  key={p.id}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded border border-[#262E40] bg-[#141824] px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate text-[#E2E8F0]">{p.title}</span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-indigo-300">
                    <input
                      type="checkbox"
                      checked={parkIds.includes(p.id)}
                      onChange={() => togglePark(p.id)}
                      className="accent-indigo-500"
                    />
                    Park untuk besok
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Today's Small Win */}
        <div className="mt-3 rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            Today&apos;s Small Win
          </div>
          <input
            type="text"
            value={smallWin}
            onChange={(e) => setSmallWin(e.target.value)}
            placeholder="Catat 1 pencapaian kecil hari ini..."
            className="mt-1.5 w-full bg-transparent text-xs text-[#F1F5F9] placeholder-[#64748B] focus:outline-none"
          />
        </div>

        {/* Quick Reflection */}
        <div className="mt-3 rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
            Quick Reflection / Catatan Besok Pagi
          </div>
          <textarea
            rows={2}
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
            placeholder="Contoh: Besok pagi jam 09:00 langsung lanjut test staging DB..."
            className="mt-1.5 w-full resize-none bg-transparent text-xs text-[#E2E8F0] placeholder-[#64748B] focus:outline-none"
          />
        </div>

        {/* Obsidian Mirror Indicator */}
        <div className="mt-3 flex items-center justify-between rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-2 text-[11px]">
          <span className="font-mono text-[#94A3B8]">
            Mirror: {summary?.obsidianTargetRelPath ?? "WorkPulse/Daily/..."}
          </span>
          <span
            className={
              summary?.obsidianSyncEnabled ? "text-emerald-400" : "text-[#64748B]"
            }
          >
            {summary?.obsidianSyncEnabled ? "✓ Auto-Sync Aktif" : "Obsidian Sync Off"}
          </span>
        </div>

        {/* Actions */}
        <div className="mt-4 flex items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSkip()}
            className="rounded-lg border border-[#262E40] bg-[#0F1219] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1B2130] disabled:opacity-40"
          >
            Skip / Cuti
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleComplete()}
            className="flex-1 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-40"
          >
            {submitting
              ? "Menyimpan..."
              : summary?.obsidianSyncEnabled
              ? "Complete Shutdown & Sync Obsidian"
              : "Complete Shutdown"}
          </button>
        </div>
      </div>
    </div>
  );
}
