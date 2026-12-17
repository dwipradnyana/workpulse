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

function buildOfflineMeetingDraft(rawText: string) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\s]+/, "").trim())
    .filter(Boolean);
  const tldr = lines.slice(0, 2).join(" ") || "Ringkasan rapat belum diisi.";
  const decisions = lines.filter((l) => /sepakat|putus|gunakan|pakai|tetap/i.test(l));
  const actionItems: EditableActionItem[] = lines
    .filter((l) => /tolong|siapkan|cek|buat|follow|kirim|todo/i.test(l))
    .map((l) => ({
      task: l,
      pic: "tidak disebut",
      deadline: "tidak disebut",
      isMine: false,
    }));

  return {
    tldr,
    decisions,
    actionItems,
    followUpDraft: `Halo tim, berikut ringkasan singkat rapat:\n- ${tldr}`,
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
          pic: it.pic || "tidak disebut",
          deadline: it.deadline || "tidak disebut",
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
      setError(err instanceof Error ? err.message : "Gagal mengekstrak catatan meeting");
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

  const handleSaveToSqlite = async () => {
    if (!title.trim()) {
      setError("Judul rapat tidak boleh kosong.");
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
            pic: a.pic || "tidak disebut",
            deadline: a.deadline || "tidak disebut",
            isMine: a.isMine,
          })),
      });
      loadIntoEditor(saved);
      setStatusMsg("Catatan rapat & action items tersimpan ke SQLite (terindeks FTS5).");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan catatan rapat");
    }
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
        pic: it.pic,
        deadline: it.deadline,
        isMine: it.isMine,
      }))
    );
    setSchemaBadge("Loaded from SQLite");
  };

  const handlePromote = async (item: EditableActionItem) => {
    if (!item.persistedId) {
      setError("Simpan catatan rapat ke SQLite terlebih dahulu sebelum mempromosikan action item.");
      return;
    }
    setError(null);
    try {
      await promoteActionItem(item.persistedId);
      setStatusMsg(`"${item.task}" dipromosikan ke Top Priorities hari ini.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mempromosikan action item");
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#F1F5F9]">
            AI Meeting Notes Extractor
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Strict JSON Schema + Anti-Halusinasi • Unknown otomatis diisi &ldquo;tidak disebut&rdquo;
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
            aiReady
              ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-300"
              : "border-amber-500/40 bg-amber-500/10 text-amber-200"
          }`}
        >
          ● {getAiProviderLabel(settings)} {aiReady ? "• Ready" : "• Configure in Settings"}
        </button>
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

      {/* Main Split Workspace (FigCraft 03 Layout) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Raw Meeting Notes */}
        <section className="flex flex-col rounded-xl border border-[#262E40] bg-[#141824] p-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#F1F5F9]">Raw Meeting Notes</h3>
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
                className="text-[11px] text-indigo-400 hover:underline"
              >
                + Baru
              </button>
            )}
          </div>

          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Judul rapat..."
              className="min-w-0 flex-1 rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="date"
              value={meetingDate}
              onChange={(e) => setMeetingDate(e.target.value)}
              className="rounded-lg border border-[#262E40] bg-[#0F1219] px-2.5 py-1.5 font-mono text-xs text-[#CBD5E1] focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <textarea
            rows={15}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={`Paste catatan rapat mentah di sini...\nContoh:\n- Sepakat pakai SQLite FTS5 untuk pencarian\n- Budi tolong siapkan endpoint retry sebelum Jumat`}
            className="mt-3 flex-1 rounded-lg border border-[#262E40] bg-[#0F1219] p-3 text-xs leading-relaxed text-[#E2E8F0] placeholder-[#64748B] focus:border-indigo-500 focus:outline-none"
          />

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={!aiReady || extracting || !rawInput.trim()}
              onClick={() => void handleExtractAi()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {extracting ? "Mengekstrak..." : "Extract Notes (JSON Schema)"}
            </button>
            <button
              type="button"
              disabled={!rawInput.trim()}
              onClick={handleExtractOffline}
              className="rounded-lg border border-[#262E40] bg-[#0F1219] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:bg-[#1B2130] disabled:opacity-40"
            >
              Offline
            </button>
          </div>
        </section>

        {/* Right: Structured Output (Editable) */}
        <section className="flex flex-col space-y-3 rounded-xl border border-[#262E40] bg-[#141824] p-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#F1F5F9]">
              Structured Output (Editable)
            </h3>
            {schemaBadge && (
              <span className="font-mono text-[11px] text-emerald-400">✓ {schemaBadge}</span>
            )}
          </div>

          {/* TL;DR */}
          <div className="rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-400">
              TL;DR
            </div>
            <textarea
              rows={2}
              value={tldr}
              onChange={(e) => setTldr(e.target.value)}
              placeholder="Ringkasan 2–3 kalimat rapat..."
              className="mt-1.5 w-full resize-none bg-transparent text-xs leading-relaxed text-[#E2E8F0] placeholder-[#64748B] focus:outline-none"
            />
          </div>

          {/* Decisions */}
          <div className="rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Decisions
              </span>
              <button
                type="button"
                onClick={() => setDecisions((d) => [...d, ""])}
                className="flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300"
              >
                <Plus className="h-3 w-3" /> Tambah
              </button>
            </div>
            {decisions.length === 0 ? (
              <p className="mt-1.5 text-xs text-[#64748B]">Belum ada keputusan tercatat.</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {decisions.map((dec, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-[#64748B]">•</span>
                    <input
                      type="text"
                      value={dec}
                      onChange={(e) =>
                        setDecisions((prev) =>
                          prev.map((v, i) => (i === idx ? e.target.value : v))
                        )
                      }
                      className="flex-1 bg-transparent text-xs text-[#E2E8F0] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setDecisions((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#64748B] hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Action Items */}
          <div className="rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Action Items (Anti-Halusinasi)
              </span>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] text-amber-400">
                  Unknown → &ldquo;tidak disebut&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setActionItems((prev) => [
                      ...prev,
                      { task: "", pic: "tidak disebut", deadline: "tidak disebut", isMine: false },
                    ])
                  }
                  className="flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300"
                >
                  <Plus className="h-3 w-3" /> Item
                </button>
              </div>
            </div>

            {actionItems.length === 0 ? (
              <p className="mt-2 text-xs text-[#64748B]">Belum ada action item.</p>
            ) : (
              <div className="mt-2 space-y-2">
                {actionItems.map((item, idx) => {
                  const hasUnknown =
                    item.pic === "tidak disebut" || item.deadline === "tidak disebut";
                  return (
                    <div
                      key={idx}
                      className={`rounded-lg border p-2.5 text-xs ${
                        hasUnknown
                          ? "border-amber-500/35 bg-amber-500/5"
                          : "border-[#262E40] bg-[#141824]"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={item.task}
                          placeholder="Deskripsi tugas..."
                          onChange={(e) =>
                            setActionItems((prev) =>
                              prev.map((v, i) => (i === idx ? { ...v, task: e.target.value } : v))
                            )
                          }
                          className="flex-1 bg-transparent font-medium text-[#F1F5F9] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setActionItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-[#64748B] hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1 text-[#94A3B8]">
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
                              className={`w-28 rounded border border-[#262E40] bg-[#0F1219] px-1.5 py-0.5 focus:outline-none ${
                                item.pic === "tidak disebut" ? "text-amber-300" : "text-[#E2E8F0]"
                              }`}
                            />
                          </label>
                          <label className="flex items-center gap-1 text-[#94A3B8]">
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
                              className={`w-28 rounded border border-[#262E40] bg-[#0F1219] px-1.5 py-0.5 focus:outline-none ${
                                item.deadline === "tidak disebut"
                                  ? "text-amber-300"
                                  : "text-[#E2E8F0]"
                              }`}
                            />
                          </label>
                        </div>

                        {item.persistedId && !item.promotedPriorityId ? (
                          <button
                            type="button"
                            onClick={() => void handlePromote(item)}
                            className="flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/25"
                          >
                            <ArrowUpRight className="h-3 w-3" />
                            Promote to Priority
                          </button>
                        ) : item.promotedPriorityId ? (
                          <span className="text-[11px] text-emerald-400">✓ Di Today Priorities</span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Follow-up Draft */}
          <div className="rounded-lg border border-[#262E40] bg-[#0F1219] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Follow-up Draft
              </span>
              <button
                type="button"
                disabled={!followUpDraft.trim()}
                onClick={() => void handleCopyFollowUp()}
                className="flex items-center gap-1 text-[11px] text-[#CBD5E1] hover:text-white disabled:opacity-40"
              >
                {copiedFollowUp ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedFollowUp ? "Tersalin" : "Copy Draft"}
              </button>
            </div>
            <textarea
              rows={2}
              value={followUpDraft}
              onChange={(e) => setFollowUpDraft(e.target.value)}
              placeholder="Draf pesan follow-up ke Slack/Teams/Email..."
              className="mt-1.5 w-full resize-none bg-transparent text-xs text-[#E2E8F0] placeholder-[#64748B] focus:outline-none"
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

      {/* Saved Meeting Notes (FTS5 Searchable) */}
      <section className="rounded-xl border border-[#262E40] bg-[#141824] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
            Arsip Meeting Notes (FTS5)
          </h3>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari notulen rapat..."
              className="w-full rounded-lg border border-[#262E40] bg-[#0F1219] py-1.5 pl-8 pr-3 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {savedMeetings.length === 0 ? (
          <p className="mt-3 text-xs text-[#64748B]">
            Belum ada notulen rapat tersimpan.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-[#262E40]">
            {savedMeetings.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <button
                  type="button"
                  onClick={() => loadIntoEditor(m)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left hover:text-indigo-300"
                >
                  <FileText className="h-4 w-4 shrink-0 text-indigo-400" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-[#F1F5F9]">{m.title}</div>
                    <div className="font-mono text-[10px] text-[#64748B]">
                      {m.meetingDate} · {m.actionItems.length} action items
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteMeetingNote(m.id)}
                  className="rounded p-1 text-[#64748B] hover:text-red-400"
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
