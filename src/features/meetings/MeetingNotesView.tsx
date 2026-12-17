import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  FileText,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Badge, Banner, Button, Card, CardHeader, IconButton, Input, Textarea } from "../../components/ui";
import { getAiProviderLabel, isAiProviderReady } from "../../lib/aiStatus";
import { cn } from "../../lib/cn";
import {
  deleteMeetingNote,
  extractMeetingNotes,
  listMeetingNotes,
  promoteActionItem,
  saveMeetingNote,
  subscribeDataChanged,
} from "../../lib/tauri";
import type {
  ActionItemRecord,
  AppSettings,
  MeetingNoteRecord,
} from "../../lib/types";

interface EditableActionItem {
  persistedId?: number;
  promotedPriorityId?: number | null;
  task: string;
  pic: string;
  deadline: string;
  isMine: boolean;
}

interface MeetingNotesViewProps {
  settings: AppSettings | null;
  onOpenSettings: () => void;
}

const UNKNOWN_VALUES = new Set(["not mentioned", "tidak disebut", "unknown", "-", "n/a", ""]);

function isUnknownValue(val: string): boolean {
  return UNKNOWN_VALUES.has(val.trim().toLowerCase());
}

function buildOfflineMeetingDraft(rawText: string) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\s]+/, "").trim())
    .filter(Boolean);
  const tldr = lines.slice(0, 2).join(" ") || "Meeting summary not filled yet.";
  const decisions = lines.filter((l) =>
    /agreed|decide|decision|use|keep|sepakat|putus/i.test(l)
  );
  const actionItems: EditableActionItem[] = lines
    .filter((l) => /please|prepare|check|create|follow|send|todo|action/i.test(l))
    .map((l) => ({
      task: l,
      pic: "not mentioned",
      deadline: "not mentioned",
      isMine: false,
    }));

  return {
    tldr,
    decisions,
    actionItems,
    followUpDraft: `Hi team, quick summary from our meeting:\n- ${tldr}`,
  };
}

export function MeetingNotesView({ settings, onOpenSettings }: MeetingNotesViewProps) {
  const today = settings?.workdayDate || new Date().toISOString().slice(0, 10);

  const [editingMeetingId, setEditingMeetingId] = useState<number | null>(null);
  const [title, setTitle] = useState("Weekly Backend Sync");
  const [meetingDate, setMeetingDate] = useState(today);
  const [rawInput, setRawInput] = useState("");

  const [tldr, setTldr] = useState("");
  const [decisions, setDecisions] = useState<string[]>([]);
  const [actionItems, setActionItems] = useState<EditableActionItem[]>([]);
  const [followUpDraft, setFollowUpDraft] = useState("");

  const [savedMeetings, setSavedMeetings] = useState<MeetingNoteRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [schemaBadge, setSchemaBadge] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [copiedFollowUp, setCopiedFollowUp] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const aiReady = isAiProviderReady(settings);

  const loadMeetings = useCallback(async () => {
    try {
      const rows = await listMeetingNotes(searchQuery || undefined);
      setSavedMeetings(rows);
    } catch {
      // ignore
    }
  }, [searchQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadMeetings(), 180);
    return () => window.clearTimeout(timer);
  }, [loadMeetings]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void subscribeDataChanged((scope) => {
      if (scope === "meetings" || scope === "all") {
        void loadMeetings();
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [loadMeetings]);

  const handleExtractAi = async () => {
    if (!rawInput.trim() || extracting) return;
    setError(null);
    setStatusMsg(null);
    setExtracting(true);
    try {
      const res = await extractMeetingNotes({
        title,
        meetingDate,
        rawText: rawInput,
      });
      setTldr(res.tldr);
      setDecisions(res.decisions);
      setActionItems(
        res.actionItems.map((it) => ({
          task: it.task,
          pic: it.pic || "not mentioned",
          deadline: it.deadline || "not mentioned",
          isMine: false,
        }))
      );
      setFollowUpDraft(res.followUpDraft);
      setSchemaBadge(
        res.retriesUsed > 0
          ? `Valid JSON Schema (${res.retriesUsed}x repair)`
          : "Valid JSON Schema"
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to extract meeting notes");
    } finally {
      setExtracting(false);
    }
  };

  const handleExtractOffline = () => {
    if (!rawInput.trim()) return;
    setError(null);
    const draft = buildOfflineMeetingDraft(rawInput);
    setTldr(draft.tldr);
    setDecisions(draft.decisions);
    setActionItems(draft.actionItems);
    setFollowUpDraft(draft.followUpDraft);
    setSchemaBadge("Offline Template");
  };

  const loadIntoEditor = (record: MeetingNoteRecord) => {
    setEditingMeetingId(record.id);
    setTitle(record.title);
    setMeetingDate(record.meetingDate);
    setRawInput(record.rawInput);
    setTldr(record.tldr);
    setDecisions(record.decisions);
    setFollowUpDraft(record.followUpDraft);
    setActionItems(
      record.actionItems.map((it: ActionItemRecord) => ({
        persistedId: it.id,
        promotedPriorityId: it.promotedPriorityId,
        task: it.task,
        pic: isUnknownValue(it.pic) ? "not mentioned" : it.pic,
        deadline: isUnknownValue(it.deadline) ? "not mentioned" : it.deadline,
        isMine: it.isMine,
      }))
    );
    setSchemaBadge("Loaded from SQLite");
  };

  const handleSaveToSqlite = async () => {
    if (!title.trim()) {
      setError("Meeting title cannot be empty.");
      return;
    }
    setError(null);
    setStatusMsg(null);
    try {
      const saved = await saveMeetingNote({
        id: editingMeetingId,
        title,
        meetingDate,
        rawInput,
        tldr,
        decisions: decisions.filter((d) => d.trim()),
        followUpDraft,
        actionItems: actionItems
          .filter((a) => a.task.trim())
          .map((a) => ({
            task: a.task,
            pic: a.pic || "not mentioned",
            deadline: a.deadline || "not mentioned",
            isMine: a.isMine,
          })),
      });
      loadIntoEditor(saved);
      setStatusMsg("Meeting notes & action items saved to SQLite (FTS5 indexed).");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save meeting notes");
    }
  };

  const handlePromote = async (item: EditableActionItem) => {
    if (!item.persistedId) {
      setError("Save meeting notes to SQLite first before promoting an action item.");
      return;
    }
    setError(null);
    try {
      await promoteActionItem(item.persistedId);
      setStatusMsg(`"${item.task}" promoted to today's Top Priorities.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to promote action item");
    }
  };

  const handleCopyFollowUp = async () => {
    if (!followUpDraft.trim()) return;
    await navigator.clipboard.writeText(followUpDraft);
    setCopiedFollowUp(true);
    window.setTimeout(() => setCopiedFollowUp(false), 1600);
  };

  const resetEditor = () => {
    setEditingMeetingId(null);
    setTitle("New Meeting");
    setRawInput("");
    setTldr("");
    setDecisions([]);
    setActionItems([]);
    setFollowUpDraft("");
    setSchemaBadge(null);
  };

  const sectionLabel = "text-[13px] font-medium text-fg-secondary";
  const ghostInput =
    "w-full bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle focus-visible:rounded-[4px] focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-muted">
          Strict JSON Schema + Anti-Hallucination · Unknown fields default to &ldquo;not mentioned&rdquo;
        </p>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[13px] text-fg-muted transition-colors hover:bg-hover hover:text-fg"
        >
          <span className={cn("h-2 w-2 rounded-full", aiReady ? "bg-success" : "bg-warning")} />
          {getAiProviderLabel(settings)} · {aiReady ? "Ready" : "Configure in Settings"}
        </button>
      </div>

      {error && <Banner tone="danger">{error}</Banner>}
      {statusMsg && <Banner tone="success">{statusMsg}</Banner>}

      <div className="grid gap-5 @[960px]:grid-cols-12">
        {/* Left: raw meeting notes */}
        <Card className="flex flex-col gap-3 @[960px]:col-span-5">
          <CardHeader
            className="mb-1"
            title="Raw meeting notes"
            actions={
              editingMeetingId ? (
                <Button size="sm" variant="ghost" icon={Plus} onClick={resetEditor}>
                  New
                </Button>
              ) : undefined
            }
          />

          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Meeting title..."
                aria-label="Meeting title"
                className="font-medium"
              />
            </div>
            <div className="w-40 shrink-0">
              <Input
                type="date"
                value={meetingDate}
                onChange={(e) => setMeetingDate(e.target.value)}
                aria-label="Meeting date"
              />
            </div>
          </div>

          <Textarea
            rows={16}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={`Paste raw meeting notes here...\nExample:\n- Agreed on using SQLite FTS5 for instant search\n- Alex to prepare retry endpoint by Friday`}
            className="flex-1"
          />

          <div className="flex gap-2">
            <Button
              variant="primary"
              icon={Sparkles}
              loading={extracting}
              disabled={!aiReady || !rawInput.trim()}
              onClick={() => void handleExtractAi()}
              className="flex-1"
            >
              {extracting ? "Extracting..." : "Extract Notes (JSON Schema)"}
            </Button>
            <Button disabled={!rawInput.trim()} onClick={handleExtractOffline}>
              Offline
            </Button>
          </div>
        </Card>

        {/* Right: structured output */}
        <Card className="flex flex-col gap-5 @[960px]:col-span-7">
          <CardHeader
            className="mb-0"
            title="Structured output"
            description="Everything here is editable before you save."
            actions={schemaBadge ? <Badge tone="success">✓ {schemaBadge}</Badge> : undefined}
          />

          <div>
            <div className={sectionLabel}>TL;DR</div>
            <Textarea
              rows={2}
              autoGrow
              value={tldr}
              onChange={(e) => setTldr(e.target.value)}
              placeholder="2–3 sentence meeting summary..."
              className="mt-1.5"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className={sectionLabel}>Decisions</span>
              <Button size="sm" variant="ghost" icon={Plus} onClick={() => setDecisions((d) => [...d, ""])}>
                Add
              </Button>
            </div>
            {decisions.length === 0 ? (
              <p className="mt-1 text-[13px] text-fg-subtle">No decisions recorded yet.</p>
            ) : (
              <ul className="mt-1 space-y-1">
                {decisions.map((dec, idx) => (
                  <li key={idx} className="group flex items-center gap-2 rounded-control px-2 py-1 hover:bg-hover">
                    <span className="text-fg-subtle">•</span>
                    <input
                      type="text"
                      value={dec}
                      aria-label={`Decision ${idx + 1}`}
                      onChange={(e) =>
                        setDecisions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      className={ghostInput}
                    />
                    <IconButton
                      icon={Trash2}
                      label="Remove decision"
                      size="sm"
                      onClick={() => setDecisions((prev) => prev.filter((_, i) => i !== idx))}
                      className="hover:text-danger"
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <span className={sectionLabel}>Action items</span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-warning">Unknown → &ldquo;not mentioned&rdquo;</span>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={Plus}
                  onClick={() =>
                    setActionItems((prev) => [
                      ...prev,
                      { task: "", pic: "not mentioned", deadline: "not mentioned", isMine: false },
                    ])
                  }
                >
                  Item
                </Button>
              </div>
            </div>

            {actionItems.length === 0 ? (
              <p className="mt-1 text-[13px] text-fg-subtle">No action items yet.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {actionItems.map((item, idx) => {
                  const hasUnknown = isUnknownValue(item.pic) || isUnknownValue(item.deadline);
                  const metaInput = (unknown: boolean) =>
                    cn(
                      "h-7 w-32 rounded-[6px] border border-border bg-surface px-2 text-[13px] outline-none focus:border-accent focus:ring-2 focus:ring-ring",
                      unknown ? "text-warning" : "text-fg",
                    );
                  return (
                    <li
                      key={idx}
                      className={cn(
                        "rounded-control border p-3",
                        hasUnknown ? "border-warning/35 bg-warning-soft" : "border-border bg-bg",
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={item.task}
                          placeholder="Task description..."
                          aria-label={`Action item ${idx + 1}`}
                          onChange={(e) =>
                            setActionItems((prev) =>
                              prev.map((v, i) => (i === idx ? { ...v, task: e.target.value } : v)),
                            )
                          }
                          className={cn(ghostInput, "font-medium")}
                        />
                        <IconButton
                          icon={Trash2}
                          label="Remove action item"
                          size="sm"
                          onClick={() => setActionItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="hover:text-danger"
                        />
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="flex items-center gap-1.5 text-fg-muted">
                            PIC
                            <input
                              type="text"
                              value={item.pic}
                              onChange={(e) =>
                                setActionItems((prev) =>
                                  prev.map((v, i) => (i === idx ? { ...v, pic: e.target.value } : v)),
                                )
                              }
                              className={metaInput(isUnknownValue(item.pic))}
                            />
                          </label>
                          <label className="flex items-center gap-1.5 text-fg-muted">
                            Deadline
                            <input
                              type="text"
                              value={item.deadline}
                              onChange={(e) =>
                                setActionItems((prev) =>
                                  prev.map((v, i) => (i === idx ? { ...v, deadline: e.target.value } : v)),
                                )
                              }
                              className={metaInput(isUnknownValue(item.deadline))}
                            />
                          </label>
                        </div>

                        {item.persistedId && !item.promotedPriorityId ? (
                          <Button size="sm" variant="ghost" icon={ArrowUpRight} onClick={() => void handlePromote(item)} className="text-accent">
                            Promote to Priority
                          </Button>
                        ) : item.promotedPriorityId ? (
                          <Badge tone="success">✓ In Today Priorities</Badge>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className={sectionLabel}>Follow-up draft</span>
              <Button
                size="sm"
                variant="ghost"
                icon={copiedFollowUp ? Check : Copy}
                disabled={!followUpDraft.trim()}
                onClick={() => void handleCopyFollowUp()}
                className={copiedFollowUp ? "[&>svg]:text-success" : undefined}
              >
                {copiedFollowUp ? "Copied" : "Copy Draft"}
              </Button>
            </div>
            <Textarea
              rows={3}
              autoGrow
              value={followUpDraft}
              onChange={(e) => setFollowUpDraft(e.target.value)}
              placeholder="Follow-up message draft for Slack/Teams/Email..."
              className="mt-1.5"
            />
          </div>

          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button variant="primary" icon={Save} onClick={() => void handleSaveToSqlite()}>
              {editingMeetingId ? "Update SQLite" : "Save to SQLite"}
            </Button>
          </div>
        </Card>
      </div>

      {/* Saved meeting notes */}
      <Card>
        <CardHeader
          title="Meeting notes archive"
          description="Full-text search (FTS5)"
          actions={
            <div className="relative w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" />
              <Input
                size="sm"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search meeting notes..."
                aria-label="Search meeting notes"
                className="pl-8"
              />
            </div>
          }
        />

        {savedMeetings.length === 0 ? (
          <p className="text-[13px] text-fg-subtle">No saved meeting notes yet.</p>
        ) : (
          <ul className="-mx-2 space-y-0.5">
            {savedMeetings.map((m) => (
              <li key={m.id} className="group flex items-center justify-between gap-3 rounded-control px-2 py-1.5 hover:bg-hover">
                <button type="button" onClick={() => loadIntoEditor(m)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <FileText className="h-4 w-4 shrink-0 text-accent" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-fg">{m.title}</div>
                    <div className="text-xs text-fg-subtle">
                      {m.meetingDate} · {m.actionItems.length} action items
                    </div>
                  </div>
                </button>
                <IconButton
                  icon={Trash2}
                  label="Delete"
                  size="sm"
                  onClick={() => void deleteMeetingNote(m.id)}
                  className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:text-danger"
                />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
