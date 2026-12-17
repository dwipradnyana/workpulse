import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  ArrowUpRight,
  Check,
  Edit3,
  Play,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  createLog,
  createPriority,
  deleteLog,
  deletePriority,
  getMorningCarryover,
  listLogs,
  listPriorities,
  parkPriority,
  promotePriority,
  startFocus,
  subscribeDataChanged,
  togglePriority,
  updateLog,
  updatePriority,
} from "../../lib/tauri";
import { formatLogTime, getTagClass, PRESET_TAGS } from "../../lib/tags";
import type { MorningCarryOverPayload, Priority, WorkLog } from "../../lib/types";
import { MorningCarryOverBanner } from "../shutdown/MorningCarryOverBanner";

interface TodayViewProps {
  onWorkdayDateChange?: (workdayDate: string) => void;
}

export function TodayView({ onWorkdayDateChange }: TodayViewProps) {
  const [workdayDate, setWorkdayDate] = useState<string>("");
  const [todayPriorities, setTodayPriorities] = useState<Priority[]>([]);
  const [parkedPriorities, setParkedPriorities] = useState<Priority[]>([]);
  const [carryOver, setCarryOver] = useState<MorningCarryOverPayload | null>(null);
  const [logs, setLogs] = useState<WorkLog[]>([]);
  const [tagFilter, setTagFilter] = useState<string>("all");

  const [newPriorityTitle, setNewPriorityTitle] = useState("");
  const [editingPriorityId, setEditingPriorityId] = useState<number | null>(null);
  const [editingPriorityTitle, setEditingPriorityTitle] = useState("");

  const [newLogContent, setNewLogContent] = useState("");
  const [newLogPriorityId, setNewLogPriorityId] = useState<number | "">("");
  const [editingLogId, setEditingLogId] = useState<number | null>(null);
  const [editingLogContent, setEditingLogContent] = useState("");

  const [error, setError] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const pData = await listPriorities();
      setWorkdayDate(pData.workdayDate);
      setTodayPriorities(pData.today);
      setParkedPriorities(pData.parked);
      onWorkdayDateChange?.(pData.workdayDate);

      const lData = await listLogs(pData.workdayDate, tagFilter);
      setLogs(lData);

      const coData = await getMorningCarryover();
      setCarryOver(coData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data Today");
    }
  }, [onWorkdayDateChange, tagFilter]);

  useEffect(() => {
    void refreshAll();
    let unlisten: (() => void) | undefined;
    void subscribeDataChanged(() => {
      void refreshAll();
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [refreshAll]);

  const handleAddPriority = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPriorityTitle.trim()) return;
    setError(null);
    try {
      await createPriority(newPriorityTitle, workdayDate || undefined);
      setNewPriorityTitle("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah prioritas");
    }
  };

  const handleSavePriorityEdit = async (id: number) => {
    if (!editingPriorityTitle.trim()) return;
    setError(null);
    try {
      await updatePriority(id, editingPriorityTitle);
      setEditingPriorityId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah prioritas");
    }
  };

  const handleAddLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLogContent.trim()) return;
    setError(null);
    try {
      await createLog({
        content: newLogContent,
        priorityId: newLogPriorityId === "" ? null : Number(newLogPriorityId),
        workdayDate: workdayDate || undefined,
      });
      setNewLogContent("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah log");
    }
  };

  const handleSaveLogEdit = async (log: WorkLog) => {
    if (!editingLogContent.trim()) return;
    setError(null);
    try {
      await updateLog({
        id: log.id,
        content: editingLogContent,
        priorityId: log.priorityId,
      });
      setEditingLogId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah log");
    }
  };

  const handlePromote = async (id: number) => {
    setError(null);
    try {
      await promotePriority(id, workdayDate || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mempromosikan prioritas");
    }
  };

  const doneCount = todayPriorities.filter((p) => p.status === "done").length;

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-amber-300 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {carryOver && (
        <MorningCarryOverBanner
          carryOver={carryOver}
          todayCount={todayPriorities.length}
          onUpdated={() => void refreshAll()}
          onError={(msg) => setError(msg)}
        />
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column (40%): Top 3 Priorities + Parking Lot */}
        <div className="space-y-4 lg:col-span-5">
          <section className="rounded-xl border border-[#262E40] bg-[#141824] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
                Top 3 Priorities
              </h2>
              <span className="font-mono text-[11px] text-[#9CA3AF]">
                {doneCount}/{todayPriorities.length} selesai
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {todayPriorities.length === 0 && (
                <p className="rounded-lg border border-dashed border-[#252A34] p-3 text-center text-xs text-[#6B7280]">
                  Belum ada prioritas hari ini. Tentukan 1–3 target utama di bawah.
                </p>
              )}

              {todayPriorities.map((item) => {
                const isDone = item.status === "done";
                const isEditing = editingPriorityId === item.id;
                return (
                  <div
                    key={item.id}
                    className="group flex items-start gap-2.5 rounded-lg border border-[#252A34] bg-[#0F1115] p-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => void togglePriority(item.id)}
                      aria-label={isDone ? "Tandai belum selesai" : "Tandai selesai"}
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                        isDone
                          ? "border-emerald-500 bg-emerald-500 text-[#0F1115]"
                          : "border-[#4B5563] hover:border-blue-400"
                      }`}
                    >
                      {isDone && <Check className="h-3 w-3 stroke-[3]" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingPriorityTitle}
                            onChange={(e) => setEditingPriorityTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void handleSavePriorityEdit(item.id);
                              if (e.key === "Escape") setEditingPriorityId(null);
                            }}
                            autoFocus
                            className="w-full rounded border border-blue-500/50 bg-[#171A21] px-2 py-0.5 text-xs text-[#F3F4F6] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSavePriorityEdit(item.id)}
                            className="text-emerald-400 hover:text-emerald-300"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span
                          className={`block text-xs leading-relaxed ${
                            isDone ? "text-[#6B7280] line-through" : "text-[#F3F4F6]"
                          }`}
                        >
                          {item.title}
                        </span>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100">
                        {!isDone && (
                          <button
                            type="button"
                            title="Mulai sesi fokus untuk prioritas ini"
                            onClick={() => void startFocus(item.id)}
                            className="rounded p-1 text-blue-400 hover:bg-[#171A21] hover:text-blue-300"
                          >
                            <Play className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Edit"
                          onClick={() => {
                            setEditingPriorityId(item.id);
                            setEditingPriorityTitle(item.title);
                          }}
                          className="rounded p-1 text-[#9CA3AF] hover:bg-[#171A21] hover:text-[#F3F4F6]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Park untuk besok"
                          onClick={() => void parkPriority(item.id)}
                          className="rounded p-1 text-[#9CA3AF] hover:bg-[#171A21] hover:text-amber-300"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Hapus"
                          onClick={() => void deletePriority(item.id)}
                          className="rounded p-1 text-[#9CA3AF] hover:bg-[#171A21] hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {todayPriorities.length < 3 && (
              <form onSubmit={(e) => void handleAddPriority(e)} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={newPriorityTitle}
                  onChange={(e) => setNewPriorityTitle(e.target.value)}
                  placeholder="Tambah prioritas hari ini..."
                  className="flex-1 rounded-lg border border-[#252A34] bg-[#0F1115] px-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </form>
            )}
          </section>

          {/* Parking Lot */}
          <section className="rounded-xl border border-[#252A34] bg-[#171A21]/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Parking Lot
              </h3>
              <span className="font-mono text-[11px] text-[#6B7280]">
                {parkedPriorities.length} item
              </span>
            </div>

            {parkedPriorities.length === 0 ? (
              <p className="mt-2.5 text-xs text-[#6B7280]">
                Tugas yang di-park akan muncul di sini agar siap dipromosikan nanti.
              </p>
            ) : (
              <div className="mt-2.5 space-y-1.5">
                {parkedPriorities.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#252A34] bg-[#0F1115]/70 px-3 py-2 text-xs"
                  >
                    <span className="truncate text-[#D1D5DB]">{item.title}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={todayPriorities.length >= 3}
                        onClick={() => void handlePromote(item.id)}
                        title={
                          todayPriorities.length >= 3
                            ? "Today sudah penuh (maks 3)"
                            : "Promote ke Today"
                        }
                        className="flex items-center gap-1 rounded border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium text-blue-300 transition hover:bg-blue-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ArrowUpRight className="h-3 w-3" />
                        Promote
                      </button>
                      <button
                        type="button"
                        onClick={() => void deletePriority(item.id)}
                        className="rounded p-1 text-[#6B7280] hover:text-red-400"
                        title="Hapus"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column (60%): Today's Work Log */}
        <section className="flex flex-col rounded-xl border border-[#262E40] bg-[#141824] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E5E7EB]">
              Today&apos;s Work Log
            </h2>
            <div className="flex flex-wrap items-center gap-1">
              {(["all", ...PRESET_TAGS] as const).map((tag) => {
                const active = tagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagFilter(tag)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                      active
                        ? "border-blue-500/50 bg-blue-500/20 font-medium text-blue-300"
                        : "border-[#252A34] bg-[#0F1115] text-[#9CA3AF] hover:text-[#F3F4F6]"
                    }`}
                  >
                    {tag === "all" ? "All" : tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inline capture */}
          <form onSubmit={(e) => void handleAddLog(e)} className="mt-3 space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={newLogContent}
                onChange={(e) => setNewLogContent(e.target.value)}
                placeholder="Catat progres, keputusan, atau blocker... (pakai #win #task #blocker)"
                className="flex-1 rounded-lg border border-[#252A34] bg-[#0F1115] px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
              >
                Add Log
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
              <div className="flex items-center gap-1.5">
                <span>Link ke priority:</span>
                <select
                  value={newLogPriorityId}
                  onChange={(e) =>
                    setNewLogPriorityId(e.target.value === "" ? "" : Number(e.target.value))
                  }
                  className="max-w-[240px] truncate rounded border border-[#252A34] bg-[#0F1115] px-2 py-0.5 text-[11px] text-[#E5E7EB] focus:outline-none"
                >
                  <option value="">Tidak dikaitkan</option>
                  {todayPriorities.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <span className="font-mono text-[#6B7280]">{logs.length} catatan</span>
            </div>
          </form>

          {/* Timeline List */}
          <div className="mt-4 divide-y divide-[#252A34] border-t border-[#252A34]">
            {logs.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#6B7280]">
                Belum ada catatan {tagFilter !== "all" ? `untuk filter ${tagFilter}` : "hari ini"}.
              </p>
            ) : (
              logs.map((log) => {
                const isEditing = editingLogId === log.id;
                return (
                  <div key={log.id} className="group flex items-start gap-3 py-3">
                    <span className="mt-0.5 shrink-0 font-mono text-[11px] text-[#6B7280]">
                      {formatLogTime(log.createdAt)}
                    </span>

                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editingLogContent}
                            onChange={(e) => setEditingLogContent(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void handleSaveLogEdit(log);
                              if (e.key === "Escape") setEditingLogId(null);
                            }}
                            autoFocus
                            className="w-full rounded border border-blue-500/50 bg-[#0F1115] px-2.5 py-1 text-xs text-[#F3F4F6] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveLogEdit(log)}
                            className="text-emerald-400 hover:text-emerald-300"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <p className="text-xs leading-relaxed text-[#E5E7EB]">{log.content}</p>
                          {(log.tags.length > 0 || log.priorityTitle) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {log.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${getTagClass(tag)}`}
                                >
                                  {tag}
                                </span>
                              ))}
                              {log.priorityTitle && (
                                <span className="rounded border border-[#252A34] bg-[#0F1115] px-2 py-0.5 text-[10px] text-[#9CA3AF]">
                                  ↳ {log.priorityTitle}
                                </span>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLogId(log.id);
                            setEditingLogContent(log.content);
                          }}
                          className="rounded p-1 text-[#9CA3AF] hover:bg-[#0F1115] hover:text-[#F3F4F6]"
                          title="Edit"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteLog(log.id)}
                          className="rounded p-1 text-[#9CA3AF] hover:bg-[#0F1115] hover:text-red-400"
                          title="Hapus"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
