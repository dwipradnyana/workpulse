import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, FolderOpen, RefreshCw, ShieldCheck } from "lucide-react";
import { Banner, Button, Card, CardHeader, Field, Input, Switch } from "../../components/ui";
import { cn } from "../../lib/cn";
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
      setError(err instanceof Error ? err.message : "Failed to select Vault folder");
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
      setStatusMsg("Obsidian Sync configuration saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save Obsidian configuration");
    }
  };

  const runSync = async (mode: "today" | "all") => {
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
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
          `Sync complete: ${report.written} written, ${report.skippedUnchanged} unchanged, ${report.conflicts.length} conflicts.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Obsidian sync failed");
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
      setStatusMsg(`Conflict '${conflict.filePath}' resolved (${strategy}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resolve conflict");
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-fg-muted">
        One-way Markdown mirror to{" "}
        <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px] text-fg-secondary">
          &lt;Vault&gt;/{subfolder || "WorkPulse"}/
        </code>{" "}
        (<code className="font-mono text-[13px]">Daily/</code>, <code className="font-mono text-[13px]">Meetings/</code>,{" "}
        <code className="font-mono text-[13px]">Brag/</code>) with SHA-256 protection so manual edits in Obsidian are never
        silently overwritten.
      </p>

      {error && <Banner tone="danger">{error}</Banner>}
      {statusMsg && <Banner tone="success">{statusMsg}</Banner>}

      <Card>
        <CardHeader title="Vault" description="Where WorkPulse writes your Markdown files." />
        <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-4">
          <Field label="Obsidian Vault Location">
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  value={vaultPath}
                  onChange={(e) => setVaultPath(e.target.value)}
                  placeholder="C:\Users\You\Documents\MyVault"
                  aria-label="Obsidian Vault Location"
                  className="font-mono text-[13px]"
                />
              </div>
              <Button icon={FolderOpen} onClick={() => void handlePickVault()} className="[&>svg]:text-accent">
                Browse Folder
              </Button>
            </div>
          </Field>

          <Field label="Managed Subfolder Name" className="max-w-xs">
            <Input
              value={subfolder}
              onChange={(e) => setSubfolder(e.target.value)}
              placeholder="WorkPulse"
              aria-label="Managed Subfolder Name"
              className="font-mono text-[13px]"
            />
          </Field>

          <Switch
            checked={autoSync}
            onCheckedChange={setAutoSync}
            label="Automatically sync daily note when completing Shutdown Ritual"
          />

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <Button type="submit" variant="primary">
              Save Settings
            </Button>
            <Button
              disabled={busy || !vaultPath.trim()}
              onClick={() => void runSync("today")}
              icon={RefreshCw}
              className={cn(busy && "[&>svg]:animate-spin")}
            >
              Sync Today
            </Button>
            <Button
              disabled={busy || !vaultPath.trim()}
              onClick={() => void runSync("all")}
              icon={RefreshCw}
              tone="accent"
              className={cn(busy && "[&>svg]:animate-spin")}
            >
              Sync All Now
            </Button>
          </div>
        </form>
      </Card>

      {conflicts.length > 0 && (
        <section className="rounded-card border border-warning/35 bg-warning-soft p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg">
            <AlertTriangle className="h-4 w-4 text-warning" />
            Manual Obsidian Edits Detected ({conflicts.length} files)
          </div>
          <p className="mt-1 text-[13px] text-fg-secondary">
            The files below differ from the last synced hash. Choose how to resolve each without losing manual notes:
          </p>

          <ul className="mt-3 space-y-2">
            {conflicts.map((c) => (
              <li
                key={c.filePath}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface p-3"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs text-fg">{c.filePath}</div>
                  <div className="text-xs text-fg-muted">
                    {c.entityType} · {c.entityKey}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="primary" onClick={() => void handleResolveConflict(c, "conflict_copy")}>
                    Save .workpulse-copy.md
                  </Button>
                  <Button size="sm" onClick={() => void handleResolveConflict(c, "keep_obsidian")}>
                    Keep Obsidian Edit
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void handleResolveConflict(c, "overwrite")}>
                    Overwrite from SQLite
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-success" />
              Synced files log
            </span>
          }
          description="SHA-256 guard"
          actions={
            lastReport ? (
              <span className="text-[13px] text-success">
                Last run: {lastReport.written} written · {lastReport.skippedUnchanged} unchanged
              </span>
            ) : undefined
          }
        />

        {syncState.length === 0 ? (
          <p className="text-[13px] text-fg-subtle">
            No files synced yet. Select your Vault folder and click &ldquo;Sync All Now&rdquo;.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {syncState.map((row) => (
              <li key={row.filePath} className="flex items-center justify-between gap-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                  <span className="truncate font-mono text-xs text-fg">{row.filePath}</span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-fg-subtle">
                  {row.entityType} · {row.syncedAt}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
