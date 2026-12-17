import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  MessageSquare,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { getAiProviderLabel, isAiProviderReady } from "../../lib/aiStatus";
import {
  deleteStandupBrag,
  generateStandup,
  listStandupBrags,
  saveStandupBrag,
  searchLogs,
  subscribeDataChanged,
} from "../../lib/tauri";
import { formatLogTime } from "../../lib/tags";
import type { AppSettings, StandupBragDoc, WorkLog } from "../../lib/types";
import { MessagePolisherPanel } from "./MessagePolisherPanel";

interface AiAssistantViewProps {
  settings: AppSettings | null;
  onOpenSettings: () => void;
}

function shiftDays(isoDate: string, delta: number): string {
  const date = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  date.setDate(date.getDate() + delta);
  return date.toISOString().slice(0, 10);
}

function formatLogsForPrompt(logs: WorkLog[]): string {
  return logs
    .map((l) => {
      const time = formatLogTime(l.createdAt);
      const priority = l.priorityTitle ? ` [Priority: ${l.priorityTitle}]` : "";
      return `- (${l.workdayDate} ${time}) ${l.content}${priority}`;
    })
    .join("\n");
}

function buildOfflineTemplate(
  kind: "standup" | "brag",
  logs: WorkLog[],
  periodStart: string,
  periodEnd: string
): string {
  if (logs.length === 0) {
    return kind === "brag"
      ? `## Brag Summary (${periodStart} to ${periodEnd})\n\n- No work logs recorded in this date range.`
      : "### Yesterday / Completed\n- No logs recorded.\n\n### Today's Focus\n- \n\n### Blockers\n- No blockers.";
  }

  const wins = logs.filter((l) => l.tags.includes("#win"));
  const blockers = logs.filter((l) => l.tags.includes("#blocker"));
  const meetings = logs.filter((l) => l.tags.includes("#meeting"));
  const others = logs.filter(
    (l) => !l.tags.includes("#win") && !l.tags.includes("#blocker") && !l.tags.includes("#meeting")
  );

  if (kind === "brag") {
    const lines = [`## Brag Summary (${periodStart} to ${periodEnd})`, ""];
    lines.push("### Key Achievements");
    (wins.length > 0 ? wins : others).forEach((l) =>
      lines.push(`- (${l.workdayDate}) ${l.content}`)
    );
    if (meetings.length > 0) {
      lines.push("", "### Collaboration & Meetings");
      meetings.forEach((l) => lines.push(`- (${l.workdayDate}) ${l.content}`));
    }
    if (blockers.length > 0) {
      lines.push("", "### Challenges / Blockers");
      blockers.forEach((l) => lines.push(`- (${l.workdayDate}) ${l.content}`));
    }
    return lines.join("\n");
  }

  const doneItems = [...wins, ...others];
  return [
    "### Yesterday / Completed",
    ...(doneItems.length > 0
      ? doneItems.map((l) => `- ${l.content}`)
      : ["- No completed task logs."]),
    "",
    "### Today's Focus",
    "- Continue active daily priorities.",
    "",
    "### Blockers",
    ...(blockers.length > 0
      ? blockers.map((l) => `- ${l.content}`)
      : ["- No blockers."]),
  ].join("\n");
}

export function AiAssistantView({ settings, onOpenSettings }: AiAssistantViewProps) {
  const baseDate = settings?.workdayDate || new Date().toISOString().slice(0, 10);

  const [subTab, setSubTab] = useState<"standup" | "polisher">("standup");
  const [kind, setKind] = useState<"standup" | "brag">("standup");
  const [periodStart, setPeriodStart] = useState(() => shiftDays(baseDate, -1));
  const [periodEnd, setPeriodEnd] = useState(baseDate);

  const [logs, setLogs] = useState<WorkLog[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [preSendText, setPreSendText] = useState("");

  const [editingDocId, setEditingDocId] = useState<number | null>(null);
  const [docTitle, setDocTitle] = useState("");
  const [outputMd, setOutputMd] = useState("");

  const [savedDocs, setSavedDocs] = useState<StandupBragDoc[]>([]);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const aiReady = isAiProviderReady(settings);
  const providerLabel = getAiProviderLabel(settings);

  const loadSavedDocs = useCallback(async () => {
    try {
      const docs = await listStandupBrags();
      setSavedDocs(docs);
    } catch {
      // ignore
    }
  }, []);

  const loadPeriodLogs = useCallback(async () => {
    try {
      const rows = await searchLogs({ dateFrom: periodStart, dateTo: periodEnd });
      setLogs(rows);
      const ids = rows.map((r) => r.id);
      setSelectedIds(ids);
      setPreSendText(formatLogsForPrompt(rows));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load logs for this period");
    }
  }, [periodEnd, periodStart]);

  useEffect(() => {
    void loadPeriodLogs();
  }, [loadPeriodLogs]);

  useEffect(() => {
    void loadSavedDocs();
    let unlisten: (() => void) | undefined;
    void subscribeDataChanged((scope) => {
      if (scope === "standup" || scope === "all") {
        void loadSavedDocs();
      }
      if (scope === "logs") {
        void loadPeriodLogs();
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [loadPeriodLogs, loadSavedDocs]);

  const handleKindChange = (nextKind: "standup" | "brag") => {
    setKind(nextKind);
    setPeriodStart(shiftDays(baseDate, nextKind === "brag" ? -6 : -1));
    setPeriodEnd(baseDate);
    setEditingDocId(null);
  };

  const toggleLogSelection = (id: number) => {
    setSelectedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      const selectedLogs = logs.filter((l) => next.includes(l.id));
      setPreSendText(formatLogsForPrompt(selectedLogs));
      return next;
    });
  };

  const defaultDocTitle = () =>
    kind === "brag"
      ? `Weekly Brag (${periodStart} to ${periodEnd})`
      : `Daily Standup (${periodEnd})`;

  const handleGenerateAi = async () => {
    setError(null);
    setStatusMsg(null);
    setGenerating(true);
    try {
      const res = await generateStandup({
        kind,
        periodStart,
        periodEnd,
        rawInput: preSendText,
      });
      setOutputMd(res.contentMd);
      if (!docTitle.trim()) setDocTitle(defaultDocTitle());
      setStatusMsg(
        `Generated using ${res.provider} (${res.model}). Review and edit before saving.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate via AI");
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateOffline = () => {
    setError(null);
    const chosen = logs.filter((l) => selectedIds.includes(l.id));
    setOutputMd(buildOfflineTemplate(kind, chosen, periodStart, periodEnd));
    if (!docTitle.trim()) setDocTitle(defaultDocTitle());
    setStatusMsg("Offline template created. You can edit the output directly.");
  };

  const handleSave = async () => {
    if (!outputMd.trim()) return;
    setError(null);
    setStatusMsg(null);
    try {
      const saved = await saveStandupBrag({
        id: editingDocId,
        kind,
        title: docTitle.trim() || defaultDocTitle(),
        periodStart,
        periodEnd,
        contentMd: outputMd,
        sourceLogIds: selectedIds,
      });
      setEditingDocId(saved.id);
      setStatusMsg("Summary saved to history.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save summary");
    }
  };

  const handleCopy = async () => {
    if (!outputMd.trim()) return;
    await navigator.clipboard.writeText(outputMd);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadMd = () => {
    if (!outputMd.trim()) return;
    const blob = new Blob([outputMd], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(docTitle.trim() || defaultDocTitle()).replace(/[^a-zA-Z0-9_-]+/g, "-")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header & Sub-tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-card)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setSubTab("standup")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
              subTab === "standup"
                ? "bg-indigo-500 text-white"
                : "text-[var(--wp-muted)] hover:text-[var(--wp-text)]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Standup &amp; Brag
          </button>
          <button
            type="button"
            onClick={() => setSubTab("polisher")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
              subTab === "polisher"
                ? "bg-indigo-500 text-white"
                : "text-[var(--wp-muted)] hover:text-[var(--wp-text)]"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Message Polisher
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
            aiReady
              ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
              : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
          }`}
        >
          ● {providerLabel}
        </button>
      </div>

      {subTab === "polisher" ? (
        <MessagePolisherPanel settings={settings} onOpenSettings={onOpenSettings} />
      ) : (
        <>
          <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--wp-text)]">
                  <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                  Standup &amp; Brag Doc Generator
                </h2>
                <p className="mt-0.5 text-xs text-[var(--wp-muted)]">
                  Select work logs, review or redact text before sending, and edit the result before
                  saving.
                </p>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => handleKindChange("standup")}
                  className={`rounded-md px-3 py-1 font-medium transition ${
                    kind === "standup"
                      ? "bg-indigo-500 text-white"
                      : "text-[var(--wp-muted)] hover:text-[var(--wp-text)]"
                  }`}
                >
                  Daily Standup
                </button>
                <button
                  type="button"
                  onClick={() => handleKindChange("brag")}
                  className={`rounded-md px-3 py-1 font-medium transition ${
                    kind === "brag"
                      ? "bg-indigo-500 text-white"
                      : "text-[var(--wp-muted)] hover:text-[var(--wp-text)]"
                  }`}
                >
                  Weekly / Brag Doc
                </button>
              </div>
            </div>

            {!aiReady && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
                  <span>
                    AI provider is not active or privacy consent is unchecked. You can still use{" "}
                    <strong>Offline Template</strong> or configure a provider in Settings.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="rounded border border-amber-500/40 px-2.5 py-0.5 text-[11px] font-medium hover:bg-amber-500/20"
                >
                  Open AI Settings
                </button>
              </div>
            )}
          </section>

          {error && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
              {statusMsg}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left: Source Logs & Pre-Send Redaction */}
            <section className="space-y-3 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--wp-text)]">
                  1. Select &amp; Review Input
                </h3>
                <span className="font-mono text-[11px] text-[var(--wp-muted)]">
                  {selectedIds.length}/{logs.length} logs
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2.5 py-1.5 text-xs text-[var(--wp-text)]"
                />
                <span className="text-[var(--wp-subtle)]">–</span>
                <input
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2.5 py-1.5 text-xs text-[var(--wp-text)]"
                />
              </div>

              <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-2.5">
                {logs.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[var(--wp-subtle)]">
                    No logs found in this date range.
                  </p>
                ) : (
                  logs.map((log) => (
                    <label
                      key={log.id}
                      className="flex cursor-pointer items-start gap-2 rounded p-1 text-xs hover:bg-[var(--wp-hover)]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(log.id)}
                        onChange={() => toggleLogSelection(log.id)}
                        className="mt-0.5 accent-indigo-500"
                      />
                      <span className="text-[var(--wp-text-secondary)]">
                        <span className="mr-1.5 font-mono text-[10px] text-[var(--wp-subtle)]">
                          {log.workdayDate}
                        </span>
                        {log.content}
                      </span>
                    </label>
                  ))
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--wp-muted)]">
                  Pre-send preview (redact any sensitive details if needed):
                </label>
                <textarea
                  rows={6}
                  value={preSendText}
                  onChange={(e) => setPreSendText(e.target.value)}
                  placeholder="Selected logs appear here..."
                  className="mt-1.5 w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-2.5 font-mono text-[11px] text-[var(--wp-text)] focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!aiReady || generating || !preSendText.trim()}
                  onClick={() => void handleGenerateAi()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {generating ? "Summarizing..." : "Generate AI"}
                </button>
                <button
                  type="button"
                  onClick={handleGenerateOffline}
                  className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-2 text-xs font-medium text-[var(--wp-text-secondary)] hover:bg-[var(--wp-hover)]"
                >
                  Offline Template
                </button>
              </div>
            </section>

            {/* Right: Editable Output */}
            <section className="flex flex-col space-y-3 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--wp-text)]">
                  2. Edit &amp; Save Markdown Output
                </h3>
                {editingDocId && (
                  <span className="font-mono text-[11px] text-indigo-500 dark:text-indigo-400">
                    Editing #{editingDocId}
                  </span>
                )}
              </div>

              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder={defaultDocTitle()}
                className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:border-indigo-500 focus:outline-none"
              />

              <textarea
                rows={13}
                value={outputMd}
                onChange={(e) => setOutputMd(e.target.value)}
                placeholder="Your Standup or Brag summary appears here and can be edited directly..."
                className="flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3 font-mono text-xs leading-relaxed text-[var(--wp-text)] focus:border-indigo-500 focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!outputMd.trim()}
                  onClick={() => void handleSave()}
                  className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-400 disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  {editingDocId ? "Update History" : "Save to History"}
                </button>

                <button
                  type="button"
                  disabled={!outputMd.trim()}
                  onClick={() => void handleCopy()}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)] hover:bg-[var(--wp-hover)] disabled:opacity-40"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? "Copied" : "Copy Markdown"}
                </button>

                <button
                  type="button"
                  disabled={!outputMd.trim()}
                  onClick={handleDownloadMd}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)] hover:bg-[var(--wp-hover)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export .md
                </button>
              </div>
            </section>
          </div>

          {/* Saved Docs */}
          <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--wp-muted)]">
                Saved Standup &amp; Brag History
              </h3>
              <span className="font-mono text-[11px] text-[var(--wp-subtle)]">
                {savedDocs.length} docs
              </span>
            </div>

            {savedDocs.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--wp-subtle)]">
                No saved summaries yet. Generate one and click &ldquo;Save to History&rdquo;.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[var(--wp-border)]">
                {savedDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDocId(doc.id);
                        setKind(doc.kind);
                        setDocTitle(doc.title);
                        setOutputMd(doc.contentMd);
                        setPeriodStart(doc.periodStart);
                        setPeriodEnd(doc.periodEnd);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left hover:text-indigo-500 dark:hover:text-indigo-300"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-400" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[var(--wp-text)]">
                          {doc.title}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--wp-subtle)]">
                          {doc.kind.toUpperCase()} · {doc.periodStart} to {doc.periodEnd}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteStandupBrag(doc.id)}
                      className="rounded p-1 text-[var(--wp-subtle)] hover:text-red-500"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
