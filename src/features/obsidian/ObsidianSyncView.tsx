import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  listObsidianSyncState,
  pickObsidianVault,
  resolveObsidianConflict,
  syncObsidianAll,
  syncObsidianDate,
  updateSettings,
} from "../../lib/tauri";
import type {
  AppSettings,
  ObsidianSyncRecord,
  ObsidianSyncReport,
  SyncConflict,
} from "../../lib/types";

interface ObsidianSyncViewProps {
  settings: AppSettings | null;
  onSettingsUpdated: (settings: AppSettings) => void;
}

export function ObsidianSyncView({
  settings,
  onSettingsUpdated,
}: ObsidianSyncViewProps) {
  const [vaultPath, setVaultPath] = useState(settings?.obsidianVaultPath ?? "");
  const [subfolder, setSubfolder] = useState(settings?.obsidianSubfolder ?? "WorkPulse");
  const [autoSync, setAutoSync] = useState(settings?.obsidianSyncEnabled ?? false);

  const [syncState, setSyncState] = useState<ObsidianSyncRecord[]>([]);
  const [lastReport, setLastReport] = useState<ObsidianSyncReport | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setVaultPath(settings.obsidianVaultPath);
    setSubfolder(settings.obsidianSubfolder || "WorkPulse");
    setAutoSync(settings.obsidianSyncEnabled);
  }, [settings]);

  const refreshState = useCallback(async () => {
    try {
      const rows = await listObsidianSyncState();
      setSyncState(rows);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const handlePickVault = async () => {
    setError(null);
    try {
      const picked = await pickObsidianVault();
      if (picked) {
        setVaultPath(picked);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memilih folder Vault");
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    try {
      const updated = await updateSettings({
        obsidianVaultPath: vaultPath,
        obsidianSubfolder: subfolder || "WorkPulse",
        obsidianSyncEnabled: autoSync,
      });
      onSettingsUpdated(updated);
      setStatusMsg("Konfigurasi Obsidian Sync tersimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan konfigurasi Obsidian");
    }
  };

  const runSync = async (mode: "today" | "all") => {
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      // Ensure latest vault config is persisted before running sync.
      const updated = await updateSettings({
        obsidianVaultPath: vaultPath,
        obsidianSubfolder: subfolder || "WorkPulse",
        obsidianSyncEnabled: autoSync,
      });
      onSettingsUpdated(updated);

      const report =
        mode === "today" ? await syncObsidianDate() : await syncObsidianAll();
      setLastReport(report);
      setConflicts(report.conflicts);
      await refreshState();

      if (report.errors.length > 0) {
        setError(report.errors.join(" | "));
      } else {
        setStatusMsg(
          `Sync selesai: ${report.written} file ditulis, ${report.skippedUnchanged} tidak berubah, ${report.conflicts.length} konflik.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sinkronisasi Obsidian gagal");
    } finally {
      setBusy(false);
    }
  };

  const handleResolveConflict = async (
    conflict: SyncConflict,
    strategy: "overwrite" | "conflict_copy" | "keep_obsidian"
  ) => {
    setError(null);
    try {
      await resolveObsidianConflict({
        filePath: conflict.filePath,
        entityType: conflict.entityType,
        entityKey: conflict.entityKey,
        strategy,
      });
      setConflicts((prev) => prev.filter((c) => c.filePath !== conflict.filePath));
      await refreshState();
      setStatusMsg(`Konflik '${conflict.filePath}' diselesaikan (${strategy}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyelesaikan konflik");
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-[#F1F5F9]">
          Obsidian Vault Sync (Dedicated Folder Mirror)
        </h2>
        <p className="mt-0.5 text-xs text-[#94A3B8]">
          One-way Markdown mirror ke{" "}
          <code className="text-[#CBD5E1]">&lt;Vault&gt;/{subfolder || "WorkPulse"}/</code>{" "}
          (`Daily/`, `Meetings/`, `Brag/`) dengan proteksi SHA-256 agar edit manual di Obsidian
          tidak tertimpa diam-diam.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}

      {/* Config Card */}
      <section className="rounded-xl border border-[#262E40] bg-[#141824] p-5">
        <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-8">
              <label className="block text-xs text-[#94A3B8]">Lokasi Obsidian Vault</label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  value={vaultPath}
                  onChange={(e) => setVaultPath(e.target.value)}
                  placeholder="C:\Users\Kamu\Documents\MyVault"
                  className="flex-1 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 font-mono text-xs text-[#F1F5F9] focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handlePickVault()}
                  className="flex items-center gap-1.5 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#E2E8F0] hover:bg-[#1B2130]"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-indigo-400" />
                  Pilih Folder
                </button>
              </div>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs text-[#94A3B8]">Nama Subfolder Terkelola</label>
              <input
                type="text"
                value={subfolder}
                onChange={(e) => setSubfolder(e.target.value)}
                placeholder="WorkPulse"
                className="mt-1 w-full rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 font-mono text-xs text-[#F1F5F9] focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#CBD5E1]">
            <input
              type="checkbox"
              checked={autoSync}
              onChange={(e) => setAutoSync(e.target.checked)}
              className="accent-indigo-500"
            />
            <span>Otomatis sinkronkan catatan harian saat menyelesaikan Shutdown Ritual</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400"
            >
              Simpan Pengaturan
            </button>
            <button
              type="button"
              disabled={busy || !vaultPath.trim()}
              onClick={() => void runSync("today")}
              className="flex items-center gap-1.5 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs text-[#E2E8F0] hover:bg-[#1B2130] disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
              Sync Hari Ini
            </button>
            <button
              type="button"
              disabled={busy || !vaultPath.trim()}
              onClick={() => void runSync("all")}
              className="flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25 disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
              Sync All Now
            </button>
          </div>
        </form>
      </section>

      {/* Conflicts */}
      {conflicts.length > 0 && (
        <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            Terdeteksi Edit Manual di Obsidian ({conflicts.length} file)
          </div>
          <p className="mt-1 text-xs text-amber-100/90">
            File berikut memiliki isi berbeda dari hash sync terakhir. Pilih tindakan agar tidak
            kehilangan catatan manual:
          </p>

          <div className="mt-3 space-y-2">
            {conflicts.map((c) => (
              <div
                key={c.filePath}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#262E40] bg-[#141824] p-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-[11px] text-[#F1F5F9]">{c.filePath}</div>
                  <div className="text-[10px] text-[#94A3B8]">
                    {c.entityType} · {c.entityKey}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleResolveConflict(c, "conflict_copy")}
                    className="rounded border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] text-indigo-300 hover:bg-indigo-500/25"
                  >
                    Simpan .workpulse-copy.md
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResolveConflict(c, "keep_obsidian")}
                    className="rounded border border-[#262E40] bg-[#0F1219] px-2.5 py-1 text-[11px] text-[#CBD5E1]"
                  >
                    Pertahankan Edit Obsidian
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResolveConflict(c, "overwrite")}
                    className="rounded border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] text-red-300"
                  >
                    Timpa dari SQLite
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sync Summary & Tracked Files */}
      <section className="rounded-xl border border-[#262E40] bg-[#141824] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Riwayat File Tersinkron (SHA-256 Guard)</span>
          </div>
          {lastReport && (
            <span className="font-mono text-[11px] text-emerald-400">
              Terakhir: {lastReport.written} ditulis · {lastReport.skippedUnchanged} unchanged
            </span>
          )}
        </div>

        {syncState.length === 0 ? (
          <p className="mt-3 text-xs text-[#64748B]">
            Belum ada file yang disinkronkan. Pilih folder Vault lalu klik &ldquo;Sync All
            Now&rdquo;.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-[#262E40]">
            {syncState.map((row) => (
              <div
                key={row.filePath}
                className="flex items-center justify-between gap-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span className="truncate font-mono text-[11px] text-[#E2E8F0]">
                    {row.filePath}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-[#64748B]">
                  {row.entityType} · {row.syncedAt}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
