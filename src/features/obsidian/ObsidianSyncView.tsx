import { useCallback, useEffect, useState } from "react";
import { errorText } from "../../lib/errorText";
import { AlertTriangle, CheckCircle2, FolderOpen, RefreshCw, ShieldCheck } from "lucide-react";
import { Banner, Button, Card, CardHeader, Field, SettingInput, Switch } from "../../components/ui";
import { cn } from "../../lib/cn";
import { formatDate, formatDateTime } from "../../lib/dates";
import { pathInVault } from "../../lib/vaultPath";
import { useSaveSettings } from "../../lib/useSaveSettings";
import {
  listObsidianSyncState,
  pickObsidianVault,
  resolveObsidianConflict,
  syncObsidianAll,
  syncObsidianDate,
} from "../../lib/tauri";
import type {
  AppSettings,
  ObsidianSyncRecord,
  ObsidianSyncReport,
  SettingsPatch,
  SyncConflict,
} from "../../lib/types";

const ENTITY_LABELS: Record<string, string> = { daily: "Daily note", meeting: "Meeting", brag: "Summary" };

const RESOLVED = {
  conflict_copy: "Kept your file and saved the WorkPulse version next to it",
  keep_obsidian: "Kept your Obsidian version",
  overwrite: "Replaced with the WorkPulse version",
};

interface ObsidianSyncViewProps {
  settings: AppSettings | null;
  onSettingsUpdated: (settings: AppSettings) => void;
}

export function ObsidianSyncView({
  settings,
  onSettingsUpdated,
}: ObsidianSyncViewProps) {
  const { save, settled } = useSaveSettings(settings, onSettingsUpdated);
  const vaultPath = settings?.obsidianVaultPath ?? "";
  const subfolder = settings?.obsidianSubfolder || "WorkPulse";
  const [syncState, setSyncState] = useState<ObsidianSyncRecord[]>([]);
  const [lastReport, setLastReport] = useState<ObsidianSyncReport | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const saveChange = async (patch: SettingsPatch) => {
    setSaved(false);
    setError(null);
    setStatusMsg(null);
    try {
      await save(patch);
      setSaved(true);
    } catch (err) {
      setError(errorText(err, "Couldn't save that change. Try again."));
    }
  };

  const handlePickVault = async () => {
    setError(null);
    try {
      const picked = await pickObsidianVault();
      if (picked) {
        await saveChange({ obsidianVaultPath: picked });
      }
    } catch (err) {
      setError(errorText(err, "Couldn't open the folder. Try again."));
    }
  };

  const runSync = async (mode: "today" | "all") => {
    setError(null);
    setStatusMsg(null);
    if (!vaultPath) {
      setError("Choose your vault folder first.");
      return;
    }
    setBusy(true);
    try {
      await settled();
      const report =
        mode === "today" ? await syncObsidianDate() : await syncObsidianAll();
      setLastReport(report);
      setConflicts(report.conflicts);
      await refreshState();

      if (report.errors.length > 0) {
        setError(report.errors.join(" | "));
      } else {
        setStatusMsg(
          `Synced: ${report.written} updated, ${report.skippedUnchanged} unchanged, ${report.conflicts.length} need your choice.`
        );
      }
    } catch (err) {
      setError(errorText(err, "Couldn't sync to Obsidian. Try again."));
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
      setStatusMsg(`${RESOLVED[strategy]} (${pathInVault(conflict.filePath, vaultPath)})`);
    } catch (err) {
      setError(errorText(err, "Couldn't resolve conflict. Try again."));
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-fg-muted">
        WorkPulse copies your work as Markdown files to{" "}
        <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[13px] text-fg-secondary">
          &lt;Vault&gt;/{subfolder || "WorkPulse"}/
        </code>{" "}
        (<code className="font-mono text-[13px]">Daily/</code>, <code className="font-mono text-[13px]">Meetings/</code>,{" "}
        <code className="font-mono text-[13px]">Brag/</code>). It only writes to Obsidian, and never
        replaces your own edits without asking.
      </p>

      <Card>
        <CardHeader
          title="Vault"
          description="Where WorkPulse writes your Markdown files. Changes are saved automatically."
          actions={
            <span role="status" className="text-[13px] text-success">
              {saved && "✓ Saved"}
            </span>
          }
        />
        <div className="space-y-4">
          <Field label="Vault folder">
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <SettingInput
                  value={vaultPath}
                  parse={(text) => text.trim()}
                  onSave={(value) => void saveChange({ obsidianVaultPath: value })}
                  placeholder="C:\Users\You\Documents\MyVault"
                  aria-label="Vault folder"
                  className="font-mono text-[13px]"
                />
              </div>
              <Button icon={FolderOpen} onClick={() => void handlePickVault()} className="[&>svg]:text-accent">
                Choose folder
              </Button>
            </div>
          </Field>

          <Field label="Folder inside the vault" className="max-w-xs">
            <SettingInput
              value={subfolder}
              onSave={(value) => void saveChange({ obsidianSubfolder: value })}
              placeholder="WorkPulse"
              aria-label="Folder inside the vault"
              className="font-mono text-[13px]"
            />
          </Field>

          <Switch
            checked={settings?.obsidianSyncEnabled ?? false}
            onCheckedChange={(next) => void saveChange({ obsidianSyncEnabled: next })}
            label="Sync the daily note when I end my day"
          />

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <Button
              disabled={busy}
              onClick={() => void runSync("today")}
              icon={RefreshCw}
              className={cn(busy && "[&>svg]:animate-spin")}
            >
              Sync today
            </Button>
            <Button
              disabled={busy}
              onClick={() => void runSync("all")}
              icon={RefreshCw}
              tone="accent"
              className={cn(busy && "[&>svg]:animate-spin")}
            >
              Sync everything
            </Button>
          </div>
        </div>
      </Card>

      {/* Below the form, so a message can't move a button away while it is being clicked. */}
      {error && <Banner reveal tone="danger">{error}</Banner>}
      {statusMsg && <Banner reveal tone="success">{statusMsg}</Banner>}

      {conflicts.length > 0 && (
        <section className="rounded-card border border-warning/35 bg-warning-soft p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg">
            <AlertTriangle className="h-4 w-4 text-warning" />
            Edited in Obsidian ({conflicts.length})
          </div>
          <p className="mt-1 text-[13px] text-fg-secondary">
            You changed these files in Obsidian since the last sync. Choose which version to keep:
          </p>

          <ul className="mt-3 space-y-2">
            {conflicts.map((c) => (
              <li
                key={c.filePath}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface p-3"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-xs text-fg" title={c.filePath}>
                    {pathInVault(c.filePath, vaultPath)}
                  </div>
                  <div className="text-xs text-fg-muted">
                    {ENTITY_LABELS[c.entityType] ?? c.entityType}
                    {c.entityType === "daily" && ` · ${formatDate(c.entityKey)}`}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="primary" onClick={() => void handleResolveConflict(c, "conflict_copy")}>
                    Keep both
                  </Button>
                  <Button size="sm" onClick={() => void handleResolveConflict(c, "keep_obsidian")}>
                    Keep Obsidian version
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void handleResolveConflict(c, "overwrite")}>
                    Use WorkPulse version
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
              Synced files
            </span>
          }
          actions={
            lastReport ? (
              <span className="text-[13px] text-success">
                Last sync: {lastReport.written} updated · {lastReport.skippedUnchanged} unchanged
              </span>
            ) : undefined
          }
        />

        {syncState.length === 0 ? (
          <p className="text-[13px] text-fg-subtle">
            No files synced yet. Choose your vault folder, then click &ldquo;Sync everything&rdquo;.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {syncState.map((row) => (
              <li key={row.filePath} className="flex items-center justify-between gap-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                  <span className="truncate font-mono text-xs text-fg" title={row.filePath}>
                    {pathInVault(row.filePath, vaultPath)}
                  </span>
                </div>
                <span className="shrink-0 text-xs text-fg-subtle">
                  {ENTITY_LABELS[row.entityType] ?? row.entityType} · {formatDateTime(row.syncedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
