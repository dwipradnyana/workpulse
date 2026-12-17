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
import { getAiProviderLabel, isAiProviderReady } from "../../lib/aiStatus";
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--wp-text)]">
            AI Meeting Notes Extractor
          </h2>
          <p className="mt-0.5 text-xs text-[var(--wp-muted)]">
            Strict JSON Schema + Anti-Hallucination • Unknown fields default to &ldquo;not
            mentioned&rdquo;
          </p>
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
          ● {getAiProviderLabel(settings)} {aiReady ? "• Ready" : "• Configure in Settings"}
        </button>
      </div>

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
        {/* Left: Raw Meeting Notes */}
        <section className="flex flex-col rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--wp-text)]">Raw Meeting Notes</h3>
            {editingMeetingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingMeetingId(null);
                  setTitle("New Meeting");
                  setRawInput("");
                  setTldr("");
                  setDecisions([]);
                  setActionItems([]);
                  setFollowUpDraft("");
                  setSchemaBadge(null);
                }}
                className="text-[11px] text-indigo-500 hover:underline dark:text-indigo-400"
              >
                + New
              </button>
            )}
          </div>

          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Meeting title..."
              className="min-w-0 flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--wp-text)] focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="date"
              value={meetingDate}
              onChange={(e) => setMeetingDate(e.target.value)}
              className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--wp-text-secondary)] focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <textarea
            rows={15}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={`Paste raw meeting notes here...\nExample:\n- Agreed on using SQLite FTS5 for instant search\n- Alex to prepare retry endpoint by Friday`}
            className="mt-3 flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3 text-xs leading-relaxed text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:border-indigo-500 focus:outline-none"
          />

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={!aiReady || extracting || !rawInput.trim()}
              onClick={() => void handleExtractAi()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {extracting ? "Extracting..." : "Extract Notes (JSON Schema)"}
            </button>
            <button
              type="button"
              disabled={!rawInput.trim()}
              onClick={handleExtractOffline}
              className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-2 text-xs font-medium text-[var(--wp-text-secondary)] hover:bg-[var(--wp-hover)] disabled:opacity-40"
            >
              Offline
            </button>
          </div>
        </section>

        {/* Right: Structured Output (Editable) */}
        <section className="flex flex-col space-y-3 rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--wp-text)]">
              Structured Output (Editable)
            </h3>
            {schemaBadge && (
              <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                ✓ {schemaBadge}
              </span>
            )}
          </div>

          {/* TL;DR */}
          <div className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-500 dark:text-indigo-400">
              TL;DR
            </div>
            <textarea
              rows={2}
              value={tldr}
              onChange={(e) => setTldr(e.target.value)}
              placeholder="2–3 sentence meeting summary..."
              className="mt-1.5 w-full resize-none bg-transparent text-xs leading-relaxed text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:outline-none"
            />
          </div>

          {/* Decisions */}
          <div className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--wp-muted)]">
                Decisions
              </span>
              <button
                type="button"
                onClick={() => setDecisions((d) => [...d, ""])}
                className="flex items-center gap-1 text-[11px] text-indigo-500 hover:text-indigo-400 dark:text-indigo-400"
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </div>
            {decisions.length === 0 ? (
              <p className="mt-1.5 text-xs text-[var(--wp-subtle)]">No decisions recorded yet.</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {decisions.map((dec, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-[var(--wp-subtle)]">•</span>
                    <input
                      type="text"
                      value={dec}
                      onChange={(e) =>
                        setDecisions((prev) =>
                          prev.map((v, i) => (i === idx ? e.target.value : v))
                        )
                      }
                      className="flex-1 bg-transparent text-xs text-[var(--wp-text)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setDecisions((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[var(--wp-subtle)] hover:text-red-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Action Items */}
          <div className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--wp-muted)]">
                Action Items (Anti-Hallucination)
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                  Unknown → &ldquo;not mentioned&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setActionItems((prev) => [
                      ...prev,
                      { task: "", pic: "not mentioned", deadline: "not mentioned", isMine: false },
                    ])
                  }
                  className="flex items-center gap-1 text-[11px] text-indigo-500 hover:text-indigo-400 dark:text-indigo-400"
                >
                  <Plus className="h-3 w-3" /> Item
                </button>
              </div>
            </div>

            {actionItems.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--wp-subtle)]">No action items yet.</p>
            ) : (
              <div className="mt-2 space-y-2">
                {actionItems.map((item, idx) => {
                  const hasUnknown =
                    isUnknownValue(item.pic) || isUnknownValue(item.deadline);
                  return (
                    <div
                      key={idx}
                      className={`rounded-lg border p-2.5 text-xs ${
                        hasUnknown
                          ? "border-amber-500/35 bg-amber-500/5"
                          : "border-[var(--wp-border)] bg-[var(--wp-card)]"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={item.task}
                          placeholder="Task description..."
                          onChange={(e) =>
                            setActionItems((prev) =>
                              prev.map((v, i) => (i === idx ? { ...v, task: e.target.value } : v))
                            )
                          }
                          className="flex-1 bg-transparent font-medium text-[var(--wp-text)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setActionItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-[var(--wp-subtle)] hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1 text-[var(--wp-muted)]">
                            PIC:
                            <input
                              type="text"
                              value={item.pic}
                              onChange={(e) =>
                                setActionItems((prev) =>
                                  prev.map((v, i) =>
                                    i === idx ? { ...v, pic: e.target.value } : v
                                  )
                                )
                              }
                              className={`w-28 rounded border border-[var(--wp-border)] bg-[var(--wp-surface)] px-1.5 py-0.5 focus:outline-none ${
                                isUnknownValue(item.pic)
                                  ? "text-amber-700 dark:text-amber-300"
                                  : "text-[var(--wp-text)]"
                              }`}
                            />
                          </label>
                          <label className="flex items-center gap-1 text-[var(--wp-muted)]">
                            Deadline:
                            <input
                              type="text"
                              value={item.deadline}
                              onChange={(e) =>
                                setActionItems((prev) =>
                                  prev.map((v, i) =>
                                    i === idx ? { ...v, deadline: e.target.value } : v
                                  )
                                )
                              }
                              className={`w-28 rounded border border-[var(--wp-border)] bg-[var(--wp-surface)] px-1.5 py-0.5 focus:outline-none ${
                                isUnknownValue(item.deadline)
                                  ? "text-amber-700 dark:text-amber-300"
                                  : "text-[var(--wp-text)]"
                              }`}
                            />
                          </label>
                        </div>

                        {item.persistedId && !item.promotedPriorityId ? (
                          <button
                            type="button"
                            onClick={() => void handlePromote(item)}
                            className="flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-600 hover:bg-indigo-500/25 dark:text-indigo-300"
                          >
                            <ArrowUpRight className="h-3 w-3" />
                            Promote to Priority
                          </button>
                        ) : item.promotedPriorityId ? (
                          <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                            ✓ In Today Priorities
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Follow-up Draft */}
          <div className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--wp-muted)]">
                Follow-up Draft
              </span>
              <button
                type="button"
                disabled={!followUpDraft.trim()}
                onClick={() => void handleCopyFollowUp()}
                className="flex items-center gap-1 text-[11px] text-[var(--wp-text-secondary)] hover:text-[var(--wp-text)] disabled:opacity-40"
              >
                {copiedFollowUp ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedFollowUp ? "Copied" : "Copy Draft"}
              </button>
            </div>
            <textarea
              rows={2}
              value={followUpDraft}
              onChange={(e) => setFollowUpDraft(e.target.value)}
              placeholder="Follow-up message draft for Slack/Teams/Email..."
              className="mt-1.5 w-full resize-none bg-transparent text-xs text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleSaveToSqlite()}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-400"
            >
              <Save className="h-3.5 w-3.5" />
              {editingMeetingId ? "Update SQLite" : "Save to SQLite"}
            </button>
          </div>
        </section>
      </div>

      {/* Saved Meeting Notes */}
      <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--wp-muted)]">
            Meeting Notes Archive (FTS5)
          </h3>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--wp-subtle)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search meeting notes..."
              className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {savedMeetings.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--wp-subtle)]">No saved meeting notes yet.</p>
        ) : (
          <div className="mt-3 divide-y divide-[var(--wp-border)]">
            {savedMeetings.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <button
                  type="button"
                  onClick={() => loadIntoEditor(m)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left hover:text-indigo-500 dark:hover:text-indigo-300"
                >
                  <FileText className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-400" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-[var(--wp-text)]">
                      {m.title}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--wp-subtle)]">
                      {m.meetingDate} · {m.actionItems.length} action items
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteMeetingNote(m.id)}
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
    </div>
  );
}
