import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, FileText, MessageSquare, Plus, Save, Sparkles, Trash2 } from "lucide-react";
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
import { deleteWithUndo } from "../../lib/deleteWithUndo";
import { BLANK_STANDUP, standupDraft, withGenerated, type StandupEditor } from "../../lib/editors";
import { errorText } from "../../lib/errorText";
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
import { replaceWithUndo, useDraft } from "../../lib/useDraft";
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

function toEditor(doc: StandupBragDoc): StandupEditor {
  return {
    ...BLANK_STANDUP,
    docId: doc.id,
    kind: doc.kind,
    title: doc.title,
    outputMd: doc.contentMd,
    periodStart: doc.periodStart,
    periodEnd: doc.periodEnd,
  };
}

export function AiAssistantView({ settings, onOpenSettings }: AiAssistantViewProps) {
  const baseDate = settings?.workdayDate || toLocalIsoDate(new Date());

  const [subTab, setSubTab] = useState<"standup" | "polisher">("standup");
  const { value: editor, stored } = useDraft(standupDraft);
  const { kind, excludedIds, redacted, docId: editingDocId, title: docTitle, outputMd } = editor;
  const periodStart = editor.periodStart || shiftDays(baseDate, kind === "brag" ? -6 : -1);
  const periodEnd = editor.periodEnd || baseDate;

  const [logs, setLogs] = useState<WorkLog[]>([]);
  const selectedLogs = useMemo(() => logs.filter((l) => !excludedIds.includes(l.id)), [excludedIds, logs]);
  const selectedIds = selectedLogs.map((l) => l.id);
  const preSendText = redacted ?? formatLogsForPrompt(selectedLogs);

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
    } catch (err) {
      setError(errorText(err, "Failed to load logs for this period"));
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
    standupDraft.patch((v) => ({
      kind: nextKind,
      periodStart: "",
      periodEnd: "",
      excludedIds: [],
      redacted: null,
      docId: null,
      // A title made for the other type would be misleading.
      title: v.docId !== null || v.title === v.autoTitle ? "" : v.title,
    }));
  };

  const changePeriod = (period: { periodStart?: string; periodEnd?: string }) =>
    standupDraft.patch({ ...period, excludedIds: [], redacted: null });

  const toggleLogSelection = (id: number) => {
    standupDraft.patch((v) => ({
      excludedIds: v.excludedIds.includes(id) ? v.excludedIds.filter((x) => x !== id) : [...v.excludedIds, id],
      redacted: null,
    }));
  };

  const defaultDocTitle = () =>
    kind === "brag"
      ? `Weekly Brag (${periodStart} to ${periodEnd})`
      : `Daily Standup (${periodEnd})`;

  const applyGenerated = (text: string) => {
    const result = { kind, periodStart, periodEnd, outputMd: text, autoTitle: defaultDocTitle() };
    const { value, unsaved } = standupDraft.get();
    replaceWithUndo(
      standupDraft,
      "Previous summary replaced",
      () => standupDraft.patch((v) => withGenerated(v, result)),
      unsaved && Boolean(value.outputMd.trim()),
    );
  };

  const startNew = () => {
    setError(null);
    setStatusMsg(null);
    replaceWithUndo(standupDraft, "Unsaved summary closed", () => standupDraft.load());
  };

  const openDoc = (doc: StandupBragDoc) => {
    setError(null);
    setStatusMsg(null);
    replaceWithUndo(standupDraft, "Unsaved summary closed", () => standupDraft.load(toEditor(doc)));
  };

  const handleDelete = async (doc: StandupBragDoc) => {
    setError(null);
    try {
      await deleteWithUndo("standup", { id: doc.id, label: doc.title }, deleteStandupBrag);
      // Text still open in the editor stays, and would be saved as a new summary.
      if (standupDraft.get().value.docId === doc.id) standupDraft.patch({ docId: null });
    } catch (err) {
      setError(errorText(err, "Failed to delete summary"));
    }
  };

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
      applyGenerated(res.contentMd);
      setStatusMsg(
        `Generated using ${res.provider} (${res.model}). Review and edit before saving.`
      );
    } catch (err) {
      setError(errorText(err, "Failed to generate via AI"));
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateOffline = () => {
    setError(null);
    applyGenerated(buildOfflineTemplate(kind, selectedLogs, periodStart, periodEnd));
    setStatusMsg("Offline template created. You can edit the output directly.");
  };

  const handleSave = async (asNew = false) => {
    if (!outputMd.trim()) return;
    setError(null);
    setStatusMsg(null);
    try {
      const saved = await saveStandupBrag({
        id: asNew ? null : editingDocId,
        kind,
        title: docTitle.trim() || defaultDocTitle(),
        periodStart,
        periodEnd,
        contentMd: outputMd,
        sourceLogIds: selectedIds,
      });
      standupDraft.load({ ...toEditor(saved), excludedIds, redacted });
      setStatusMsg(asNew ? "Saved as a new summary." : "Summary saved to history.");
    } catch (err) {
      setError(errorText(err, "Failed to save summary"));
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
                <Input type="date" size="sm" value={periodStart} onChange={(e) => changePeriod({ periodStart: e.target.value })} aria-label="Period start" />
                <span className="text-fg-subtle">–</span>
                <Input type="date" size="sm" value={periodEnd} onChange={(e) => changePeriod({ periodEnd: e.target.value })} aria-label="Period end" />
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
                  onChange={(e) => standupDraft.patch({ redacted: e.target.value })}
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
                actions={
                  editingDocId || stored ? (
                    <>
                      {editingDocId && <Badge tone="accent">Editing saved summary</Badge>}
                      <Button size="sm" variant="ghost" icon={Plus} onClick={startNew}>
                        New
                      </Button>
                    </>
                  ) : undefined
                }
              />

              <Input
                value={docTitle}
                onChange={(e) => standupDraft.patch({ title: e.target.value })}
                placeholder={defaultDocTitle()}
                aria-label="Document title"
                className="font-medium"
              />

              <Textarea
                rows={14}
                value={outputMd}
                onChange={(e) => standupDraft.patch({ outputMd: e.target.value })}
                placeholder="Your Standup or Brag summary appears here and can be edited directly..."
                className="flex-1 font-mono text-[13px] leading-[21px]"
              />

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" icon={Save} disabled={!outputMd.trim()} onClick={() => void handleSave()}>
                  {editingDocId ? "Update History" : "Save to History"}
                </Button>
                {editingDocId && (
                  <Button disabled={!outputMd.trim()} onClick={() => void handleSave(true)}>
                    Save as new
                  </Button>
                )}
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
              {stored && <p className="text-xs text-fg-muted">Draft saved on this PC</p>}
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
                      onClick={() => openDoc(doc)}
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
                      onClick={() => void handleDelete(doc)}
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
