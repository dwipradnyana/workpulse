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
      setError(err instanceof Error ? err.message : "Failed to load Today view");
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
      setError(err instanceof Error ? err.message : "Failed to add priority");
    }
  };

  const handleSavePriorityEdit = async (id: number) => {
    if (!editingPriorityTitle.trim()) return;
    setError(null);
    try {
      await updatePriority(id, editingPriorityTitle);
      setEditingPriorityId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update priority");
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
      setError(err instanceof Error ? err.message : "Failed to add log");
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
      setError(err instanceof Error ? err.message : "Failed to update log");
    }
  };

  const handlePromote = async (id: number) => {
    setError(null);
    try {
      await promotePriority(id, workdayDate || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to promote priority");
    }
  };

  const doneCount = todayPriorities.filter((p) => p.status === "done").length;

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center justify-between rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-amber-700 hover:opacity-80 dark:text-amber-300"
          >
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
        {/* Left Column: Top 3 Priorities + Parking Lot */}
        <div className="space-y-4 lg:col-span-5">
          <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--wp-text)]">
                Top 3 Priorities
              </h2>
              <span className="font-mono text-[11px] text-[var(--wp-muted)]">
                {doneCount}/{todayPriorities.length} done
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {todayPriorities.length === 0 && (
                <p className="rounded-lg border border-dashed border-[var(--wp-border)] p-3 text-center text-xs text-[var(--wp-subtle)]">
                  No priorities for today yet. Set 1–3 main targets below.
                </p>
              )}

              {todayPriorities.map((item) => {
                const isDone = item.status === "done";
                const isEditing = editingPriorityId === item.id;
                return (
                  <div
                    key={item.id}
                    className="group flex items-start gap-2.5 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => void togglePriority(item.id)}
                      aria-label={isDone ? "Mark as incomplete" : "Mark as done"}
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                        isDone
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-[var(--wp-border-strong)] hover:border-indigo-400"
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
                            className="w-full rounded border border-indigo-500/50 bg-[var(--wp-card)] px-2 py-0.5 text-xs text-[var(--wp-text)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSavePriorityEdit(item.id)}
                            className="text-emerald-500 hover:text-emerald-400"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span
                          className={`block text-xs leading-relaxed ${
                            isDone
                              ? "text-[var(--wp-subtle)] line-through"
                              : "text-[var(--wp-text)]"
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
                            title="Start focus session for this priority"
                            onClick={() => void startFocus(item.id)}
                            className="rounded p-1 text-indigo-500 hover:bg-[var(--wp-hover)] dark:text-indigo-400"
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
                          className="rounded p-1 text-[var(--wp-muted)] hover:bg-[var(--wp-hover)] hover:text-[var(--wp-text)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Park for tomorrow"
                          onClick={() => void parkPriority(item.id)}
                          className="rounded p-1 text-[var(--wp-muted)] hover:bg-[var(--wp-hover)] hover:text-amber-500"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete"
                          onClick={() => void deletePriority(item.id)}
                          className="rounded p-1 text-[var(--wp-muted)] hover:bg-[var(--wp-hover)] hover:text-red-500"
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
                  placeholder="Add a priority for today..."
                  className="flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:border-indigo-500 focus:outline-none"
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
          <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--wp-muted)]">
                Parking Lot
              </h3>
              <span className="font-mono text-[11px] text-[var(--wp-subtle)]">
                {parkedPriorities.length} items
              </span>
            </div>

            {parkedPriorities.length === 0 ? (
              <p className="mt-2.5 text-xs text-[var(--wp-subtle)]">
                Parked tasks appear here so you can promote them when ready.
              </p>
            ) : (
              <div className="mt-2.5 space-y-1.5">
                {parkedPriorities.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-2 text-xs"
                  >
                    <span className="truncate text-[var(--wp-text-secondary)]">{item.title}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={todayPriorities.length >= 3}
                        onClick={() => void handlePromote(item.id)}
                        title={
                          todayPriorities.length >= 3
                            ? "Today is full (max 3)"
                            : "Promote to Today"
                        }
                        className="flex items-center gap-1 rounded border border-indigo-500/35 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-600 transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-40 dark:text-indigo-300"
                      >
                        <ArrowUpRight className="h-3 w-3" />
                        Promote
                      </button>
                      <button
                        type="button"
                        onClick={() => void deletePriority(item.id)}
                        className="rounded p-1 text-[var(--wp-subtle)] hover:text-red-500"
                        title="Delete"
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

        {/* Right Column: Today's Work Log */}
        <section className="flex flex-col rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--wp-text)]">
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
                        ? "border-indigo-500/50 bg-indigo-500/15 font-medium text-indigo-600 dark:text-indigo-300"
                        : "border-[var(--wp-border)] bg-[var(--wp-surface)] text-[var(--wp-muted)] hover:text-[var(--wp-text)]"
                    }`}
                  >
                    {tag === "all" ? "All" : tag}
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={(e) => void handleAddLog(e)} className="mt-3 space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={newLogContent}
                onChange={(e) => setNewLogContent(e.target.value)}
                placeholder="Log what you just finished, a #blocker, or a #win..."
                className="flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-2 text-xs text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
              >
                Add Log
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--wp-muted)]">
              <div className="flex items-center gap-1.5">
                <span>Link to priority:</span>
                <select
                  value={newLogPriorityId}
                  onChange={(e) =>
                    setNewLogPriorityId(e.target.value === "" ? "" : Number(e.target.value))
                  }
                  className="max-w-[240px] truncate rounded border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2 py-0.5 text-[11px] text-[var(--wp-text-secondary)] focus:outline-none"
                >
                  <option value="">Unlinked</option>
                  {todayPriorities.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <span className="font-mono text-[var(--wp-subtle)]">{logs.length} entries</span>
            </div>
          </form>

          <div className="mt-4 divide-y divide-[var(--wp-border)] border-t border-[var(--wp-border)]">
            {logs.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--wp-subtle)]">
                No entries {tagFilter !== "all" ? `for filter ${tagFilter}` : "recorded today"}.
              </p>
            ) : (
              logs.map((log) => {
                const isEditing = editingLogId === log.id;
                return (
                  <div key={log.id} className="group flex items-start gap-3 py-3">
                    <span className="mt-0.5 shrink-0 font-mono text-[11px] text-[var(--wp-subtle)]">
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
                            className="w-full rounded border border-indigo-500/50 bg-[var(--wp-surface)] px-2.5 py-1 text-xs text-[var(--wp-text)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveLogEdit(log)}
                            className="text-emerald-500 hover:text-emerald-400"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <p className="text-xs leading-relaxed text-[var(--wp-text)]">
                            {log.content}
                          </p>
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
                                <span className="rounded border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2 py-0.5 text-[10px] text-[var(--wp-muted)]">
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
                          className="rounded p-1 text-[var(--wp-muted)] hover:bg-[var(--wp-hover)] hover:text-[var(--wp-text)]"
                          title="Edit"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteLog(log.id)}
                          className="rounded p-1 text-[var(--wp-muted)] hover:bg-[var(--wp-hover)] hover:text-red-500"
                          title="Delete"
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
