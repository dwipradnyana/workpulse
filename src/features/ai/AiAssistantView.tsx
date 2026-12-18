import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Download, FileText, MessageSquare, Save, Sparkles, Trash2 } from "lucide-react";
import {
  Badge,
  Banner,
  Button,
  Card,
  CardHeader,
  Field,
  IconButton,
  Input,
  SegmentedControl,
  Textarea,
} from "../../components/ui";
import { cn } from "../../lib/cn";
import { toLocalIsoDate } from "../../lib/dates";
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
  return toLocalIsoDate(date);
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
  const baseDate = settings?.workdayDate || toLocalIsoDate(new Date());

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="AI tool"
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: "standup", label: "Standup & Brag", icon: Sparkles },
            { value: "polisher", label: "Message Polisher", icon: MessageSquare },
          ]}
        />

        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[13px] text-fg-muted transition-colors hover:bg-hover hover:text-fg"
        >
          <span className={cn("h-2 w-2 rounded-full", aiReady ? "bg-success" : "bg-warning")} />
          {providerLabel}
        </button>
      </div>

      {subTab === "polisher" ? (
        <MessagePolisherPanel settings={settings} onOpenSettings={onOpenSettings} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-fg-muted">
              Select work logs, review or redact text before sending, and edit the result before saving.
            </p>
            <SegmentedControl
              ariaLabel="Summary type"
              size="sm"
              value={kind}
              onChange={handleKindChange}
              options={[
                { value: "standup", label: "Daily Standup" },
                { value: "brag", label: "Weekly / Brag Doc" },
              ]}
            />
          </div>

          {!aiReady && (
            <Banner
              tone="warning"
              action={
                <Button size="sm" onClick={onOpenSettings}>
                  Open AI Settings
                </Button>
              }
            >
              AI provider is not active or privacy consent is unchecked. You can still use{" "}
              <strong className="font-semibold">Offline Template</strong> or configure a provider in Settings.
            </Banner>
          )}

          {error && <Banner tone="danger">{error}</Banner>}
          {statusMsg && <Banner tone="success">{statusMsg}</Banner>}

          <div className="grid gap-5 @[960px]:grid-cols-12">
            {/* Left: source logs & pre-send redaction */}
            <Card className="flex flex-col gap-4 @[960px]:col-span-5">
              <CardHeader
                className="mb-0"
                title="1. Select & review input"
                actions={
                  <span className="text-[13px] text-fg-muted tabular-nums">
                    {selectedIds.length}/{logs.length} logs
                  </span>
                }
              />

              <div className="flex items-center gap-2">
                <Input type="date" size="sm" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} aria-label="Period start" />
                <span className="text-fg-subtle">–</span>
                <Input type="date" size="sm" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} aria-label="Period end" />
              </div>

              <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-control border border-border bg-bg p-1.5">
                {logs.length === 0 ? (
                  <p className="py-4 text-center text-[13px] text-fg-subtle">No logs found in this date range.</p>
                ) : (
                  logs.map((log) => (
                    <label
                      key={log.id}
                      className="flex cursor-pointer items-start gap-2.5 rounded-[6px] px-2 py-1.5 text-[13px] hover:bg-hover"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(log.id)}
                        onChange={() => toggleLogSelection(log.id)}
                        className="mt-[3px] h-3.5 w-3.5 shrink-0 accent-accent"
                      />
                      <span className="text-fg-secondary">
                        <span className="mr-1.5 font-mono text-[11px] text-fg-subtle">{log.workdayDate}</span>
                        {log.content}
                      </span>
                    </label>
                  ))
                )}
              </div>

              <Field label="Pre-send preview" hint="Redact any sensitive details before sending to the AI.">
                <Textarea
                  rows={6}
                  value={preSendText}
                  onChange={(e) => setPreSendText(e.target.value)}
                  placeholder="Selected logs appear here..."
                  className="font-mono text-xs leading-5"
                />
              </Field>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  icon={Sparkles}
                  loading={generating}
                  disabled={!aiReady || !preSendText.trim()}
                  onClick={() => void handleGenerateAi()}
                  className="flex-1"
                >
                  {generating ? "Summarizing..." : "Generate AI"}
                </Button>
                <Button onClick={handleGenerateOffline}>Offline Template</Button>
              </div>
            </Card>

            {/* Right: editable output */}
            <Card className="flex flex-col gap-4 @[960px]:col-span-7">
              <CardHeader
                className="mb-0"
                title="2. Edit & save Markdown output"
                actions={editingDocId ? <Badge tone="accent">Editing #{editingDocId}</Badge> : undefined}
              />

              <Input
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder={defaultDocTitle()}
                aria-label="Document title"
                className="font-medium"
              />

              <Textarea
                rows={14}
                value={outputMd}
                onChange={(e) => setOutputMd(e.target.value)}
                placeholder="Your Standup or Brag summary appears here and can be edited directly..."
                className="flex-1 font-mono text-[13px] leading-[21px]"
              />

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" icon={Save} disabled={!outputMd.trim()} onClick={() => void handleSave()}>
                  {editingDocId ? "Update History" : "Save to History"}
                </Button>
                <Button
                  icon={copied ? Check : Copy}
                  disabled={!outputMd.trim()}
                  onClick={() => void handleCopy()}
                  className={copied ? "[&>svg]:text-success" : undefined}
                >
                  {copied ? "Copied" : "Copy Markdown"}
                </Button>
                <Button icon={Download} disabled={!outputMd.trim()} onClick={handleDownloadMd}>
                  Export .md
                </Button>
              </div>
            </Card>
          </div>

          {/* Saved docs */}
          <Card>
            <CardHeader
              title="Saved Standup & Brag history"
              actions={<span className="text-[13px] text-fg-muted tabular-nums">{savedDocs.length} docs</span>}
            />

            {savedDocs.length === 0 ? (
              <p className="text-[13px] text-fg-subtle">
                No saved summaries yet. Generate one and click &ldquo;Save to History&rdquo;.
              </p>
            ) : (
              <ul className="-mx-2 space-y-0.5">
                {savedDocs.map((doc) => (
                  <li key={doc.id} className="group flex items-center justify-between gap-3 rounded-control px-2 py-1.5 hover:bg-hover">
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
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-accent" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-fg">{doc.title}</div>
                        <div className="text-xs text-fg-subtle">
                          {doc.kind === "brag" ? "Brag" : "Standup"} · {doc.periodStart} to {doc.periodEnd}
                        </div>
                      </div>
                    </button>
                    <IconButton
                      icon={Trash2}
                      label="Delete"
                      size="sm"
                      onClick={() => void deleteStandupBrag(doc.id).catch((err) => setError(err instanceof Error ? err.message : "Failed to delete summary"))}
                      tone="danger"
                      className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
