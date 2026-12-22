import { useCallback, useEffect, useState } from "react";
import { Archive, ArrowUpRight, Check, Edit3, Inbox, ListTodo, Play, Plus, SendHorizontal, Trash2 } from "lucide-react";
import {
  Badge,
  Banner,
  Button,
  Card,
  CardHeader,
  EmptyState,
  FilterChip,
  IconButton,
  Input,
  PageHeader,
  Select,
  Tooltip,
} from "../../components/ui";
import { cn } from "../../lib/cn";
import { deleteWithUndo } from "../../lib/deleteWithUndo";
import { errorText } from "../../lib/errorText";
import { getGreeting } from "../../lib/greeting";
import { ONBOARDING_FLAG, onboardingStatus } from "../../lib/onboarding";
import { readFlag, writeFlag } from "../../lib/storedFlag";
import {
  createLog,
  createPriority,
  deleteLog,
  deletePriority,
  getMorningCarryover,
  getOnboardingSteps,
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
import { formatLogTime, getTagTone, PRESET_TAGS } from "../../lib/tags";
import type { MorningCarryOverPayload, OnboardingSteps, Priority, WorkLog } from "../../lib/types";
import { MorningCarryOverBanner } from "../shutdown/MorningCarryOverBanner";
import { GettingStartedCard } from "./GettingStartedCard";

interface TodayViewProps {
  onWorkdayDateChange?: (workdayDate: string) => void;
  /** A focus session is running or paused; starting another would silently end it. */
  focusActive?: boolean;
  hotkey: string;
  onOpenSettings: () => void;
}

export function TodayView({ onWorkdayDateChange, focusActive = false, hotkey, onOpenSettings }: TodayViewProps) {
  const [workdayDate, setWorkdayDate] = useState<string>("");
  const [todayPriorities, setTodayPriorities] = useState<Priority[]>([]);
  const [parkedPriorities, setParkedPriorities] = useState<Priority[]>([]);
  const [carryOver, setCarryOver] = useState<MorningCarryOverPayload | null>(null);
  /** Null once the user knows their way around. */
  const [onboarding, setOnboarding] = useState<OnboardingSteps | null>(null);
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

      const flag = readFlag(ONBOARDING_FLAG);
      if (flag !== "done") {
        const steps = await getOnboardingSteps();
        const status = onboardingStatus(flag, steps);
        if (status !== flag) writeFlag(ONBOARDING_FLAG, status);
        setOnboarding(status === "active" ? steps : null);
      }
    } catch (err) {
      setError(errorText(err, "Couldn't load today's work. Try again."));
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
    // The app can stay open overnight: pick up the new workday when the user returns.
    const onFocus = () => void refreshAll();
    window.addEventListener("focus", onFocus);
    return () => {
      unlisten?.();
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshAll]);

  const handleAddPriority = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPriorityTitle.trim()) return;
    setError(null);
    try {
      await createPriority(newPriorityTitle, workdayDate || undefined);
      setNewPriorityTitle("");
    } catch (err) {
      setError(errorText(err, "Couldn't add priority. Try again."));
    }
  };

  const handleSavePriorityEdit = async (id: number) => {
    if (!editingPriorityTitle.trim()) return;
    setError(null);
    try {
      await updatePriority(id, editingPriorityTitle);
      setEditingPriorityId(null);
    } catch (err) {
      setError(errorText(err, "Couldn't update priority. Try again."));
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
      setError(errorText(err, "Couldn't save the log. Try again."));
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
      setError(errorText(err, "Couldn't update log. Try again."));
    }
  };

  const handlePromote = async (id: number) => {
    setError(null);
    try {
      await promotePriority(id, workdayDate || undefined);
    } catch (err) {
      setError(errorText(err, "Couldn't move it to today. Try again."));
    }
  };

  /** Runs a one-click action and shows its error instead of dropping it. */
  const run = (action: () => Promise<unknown>, fallback: string) => {
    setError(null);
    void action().catch((err) => setError(errorText(err, fallback)));
  };

  const doneCount = todayPriorities.filter((p) => p.status === "done").length;

  // Finished priorities make room for new ones.
  const todayFull = todayPriorities.length - doneCount >= 3;

  return (
    <div className="space-y-6">
      <PageHeader title={getGreeting(new Date())} subtitle="Here's your day at a glance." />

      {error && (
        <Banner tone="warning" onDismiss={() => setError(null)}>
          {error}
        </Banner>
      )}

      {carryOver && (
        <MorningCarryOverBanner
          carryOver={carryOver}
          todayFull={todayFull}
          onUpdated={() => void refreshAll()}
          onError={(msg) => setError(msg)}
        />
      )}

      {onboarding && (
        <GettingStartedCard
          steps={onboarding}
          hotkey={hotkey}
          onOpenSettings={onOpenSettings}
          onHide={() => {
            writeFlag(ONBOARDING_FLAG, "done");
            setOnboarding(null);
          }}
        />
      )}

      {/* Logging is the most frequent action, so it stays above the fold at any window size. */}
      <form
        onSubmit={(e) => void handleAddLog(e)}
        className="rounded-card border border-border-strong bg-surface p-2 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-ring"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newLogContent}
            onChange={(e) => setNewLogContent(e.target.value)}
            placeholder="Log what you just finished, a #blocker, or a #win..."
            aria-label="New log entry"
            className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm text-fg outline-none placeholder:text-fg-subtle"
          />
          <IconButton
            type="submit"
            icon={SendHorizontal}
            label="Save log"
            variant="primary"
          />
        </div>
        <div className="mt-1 flex items-center gap-2 px-1 text-[13px] text-fg-muted">
          <ListTodo className="h-3.5 w-3.5 shrink-0" />
          <span className="shrink-0">Link to priority</span>
          <Select
            size="sm"
            value={newLogPriorityId}
            onChange={(e) => setNewLogPriorityId(e.target.value === "" ? "" : Number(e.target.value))}
            wrapperClassName="min-w-0 max-w-[260px]"
            className="truncate border-transparent bg-transparent hover:border-border"
          >
            <option value="">None</option>
            {todayPriorities.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
        </div>
      </form>

      <div className="grid gap-5 @[960px]:grid-cols-12">
        {/* Left column: Top 3 Priorities + Parking Lot */}
        <div className="space-y-5 @[960px]:col-span-5">
          <Card>
            <CardHeader
              title="Top 3 Priorities"
              actions={
                <span className="text-[13px] text-fg-muted tabular-nums">
                  {doneCount}/{todayPriorities.length} done
                </span>
              }
            />

            <ul className="space-y-1">
              {todayPriorities.length === 0 && (
                <li className="rounded-control border border-dashed border-border p-4 text-center text-[13px] text-fg-subtle">
                  No priorities for today yet. Set 1–3 main targets below.
                </li>
              )}

              {todayPriorities.map((item) => {
                const isDone = item.status === "done";
                const isEditing = editingPriorityId === item.id;
                return (
                  <li
                    key={item.id}
                    className="flex items-start gap-3 rounded-control px-2 py-2 transition-colors hover:bg-hover"
                  >
                    <button
                      type="button"
                      onClick={() => run(() => togglePriority(item.id), "Couldn't update priority. Try again.")}
                      aria-label={isDone ? "Mark as incomplete" : "Mark as done"}
                      className={cn(
                        "mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors",
                        isDone ? "border-accent bg-accent text-accent-fg" : "border-border-strong hover:border-accent",
                      )}
                    >
                      {isDone && <Check className="h-3 w-3 stroke-[3]" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <Input
                            size="sm"
                            value={editingPriorityTitle}
                            onChange={(e) => setEditingPriorityTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void handleSavePriorityEdit(item.id);
                              if (e.key === "Escape") setEditingPriorityId(null);
                            }}
                            autoFocus
                          />
                          <IconButton
                            icon={Check}
                            label="Save"
                            size="sm"
                            onClick={() => void handleSavePriorityEdit(item.id)}
                            tone="success"
                          />
                        </div>
                      ) : (
                        <span className={cn("block text-sm", isDone ? "text-fg-subtle line-through" : "text-fg")}>
                          {item.title}
                        </span>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        {!isDone && (
                          <Tooltip content={focusActive ? "Finish the current focus session first" : "Start focus session"}>
                            <span className="inline-flex">
                              <IconButton
                                icon={Play}
                                label="Start focus session for this priority"
                                size="sm"
                                disabled={focusActive}
                                onClick={() => run(() => startFocus(item.id), "Couldn't start focus session. Try again.")}
                                tone="accent"
                              />
                            </span>
                          </Tooltip>
                        )}
                        <Tooltip content="Edit">
                          <IconButton
                            icon={Edit3}
                            label="Edit"
                            size="sm"
                            onClick={() => {
                              setEditingPriorityId(item.id);
                              setEditingPriorityTitle(item.title);
                            }}
                          />
                        </Tooltip>
                        {!isDone && (
                          <Tooltip content="Move to Parking Lot">
                            <IconButton
                              icon={Archive}
                              label="Move to Parking Lot"
                              size="sm"
                              onClick={() => run(() => parkPriority(item.id), "Couldn't park priority. Try again.")}
                            />
                          </Tooltip>
                        )}
                        <Tooltip content="Delete">
                          <IconButton
                            icon={Trash2}
                            label="Delete"
                            size="sm"
                            onClick={() => run(() => deleteWithUndo("priority", { id: item.id, label: item.title }, deletePriority), "Couldn't delete priority. Try again.")}
                            tone="danger"
                          />
                        </Tooltip>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {todayFull ? (
              <p className="mt-3 px-2 text-[13px] text-fg-muted">Finish or park one to add another.</p>
            ) : (
              <form onSubmit={(e) => void handleAddPriority(e)} className="mt-3 flex gap-2">
                <Input
                  value={newPriorityTitle}
                  onChange={(e) => setNewPriorityTitle(e.target.value)}
                  placeholder="Add a priority for today..."
                />
                <Button type="submit" variant="primary" icon={Plus}>
                  Add
                </Button>
              </form>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Parking Lot"
              actions={<span className="text-[13px] text-fg-muted tabular-nums">{parkedPriorities.length} items</span>}
            />

            {parkedPriorities.length === 0 ? (
              <p className="text-[13px] text-fg-subtle">Parked tasks appear here so you can move them back when ready.</p>
            ) : (
              <ul className="space-y-1">
                {parkedPriorities.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-control px-2 py-1.5 text-sm hover:bg-hover"
                  >
                    <span className="truncate text-fg-secondary">{item.title}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={ArrowUpRight}
                        disabled={todayFull}
                        onClick={() => void handlePromote(item.id)}
                        title={todayFull ? "Finish or park one of today's 3 first" : "Move to Today"}
                        tone="accent"
                      >
                        Move to Today
                      </Button>
                      <IconButton
                        icon={Trash2}
                        label="Delete"
                        size="sm"
                        onClick={() => run(() => deleteWithUndo("priority", { id: item.id, label: item.title }, deletePriority), "Couldn't delete priority. Try again.")}
                        tone="danger"
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Right column: Today's Work Log */}
        <Card className="flex flex-col @[960px]:col-span-7">
          <CardHeader
            title="Today's Work Log"
            actions={<span className="text-[13px] text-fg-muted tabular-nums">{logs.length} entries</span>}
          />

          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by tag">
            {(["all", ...PRESET_TAGS] as const).map((tag) => (
              <FilterChip key={tag} active={tagFilter === tag} onClick={() => setTagFilter(tag)}>
                {tag === "all" ? "All" : tag}
              </FilterChip>
            ))}
          </div>

          <ul className="mt-2 divide-y divide-border">
            {logs.length === 0 ? (
              <li>
                <EmptyState
                  icon={Inbox}
                  title={tagFilter !== "all" ? `No entries for ${tagFilter}` : "Nothing logged yet today"}
                  description="Log what you finish as you go — it feeds your standup and brag doc."
                />
              </li>
            ) : (
              logs.map((log) => {
                const isEditing = editingLogId === log.id;
                return (
                  <li key={log.id} className="flex items-start gap-3 py-3">
                    <span className="mt-px w-11 shrink-0 font-mono text-xs leading-5 text-fg-subtle">
                      {formatLogTime(log.createdAt)}
                    </span>

                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <Input
                            size="sm"
                            value={editingLogContent}
                            onChange={(e) => setEditingLogContent(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void handleSaveLogEdit(log);
                              if (e.key === "Escape") setEditingLogId(null);
                            }}
                            autoFocus
                          />
                          <IconButton
                            icon={Check}
                            label="Save"
                            size="sm"
                            onClick={() => void handleSaveLogEdit(log)}
                            tone="success"
                          />
                        </div>
                      ) : (
                        <>
                          <p className="text-sm text-fg">{log.content}</p>
                          {(log.tags.length > 0 || log.priorityTitle) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {log.tags.map((tag) => (
                                <Badge key={tag} tone={getTagTone(tag)}>
                                  {tag}
                                </Badge>
                              ))}
                              {log.priorityTitle && (
                                <span className="text-xs text-fg-muted">↳ {log.priorityTitle}</span>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <Tooltip content="Edit">
                          <IconButton
                            icon={Edit3}
                            label="Edit"
                            size="sm"
                            onClick={() => {
                              setEditingLogId(log.id);
                              setEditingLogContent(log.content);
                            }}
                          />
                        </Tooltip>
                        <Tooltip content="Delete">
                          <IconButton
                            icon={Trash2}
                            label="Delete"
                            size="sm"
                            onClick={() => run(() => deleteWithUndo("log", { id: log.id, label: log.content }, deleteLog), "Couldn't delete log. Try again.")}
                            tone="danger"
                          />
                        </Tooltip>
                      </div>
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}
