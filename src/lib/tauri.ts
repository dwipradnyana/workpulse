import { toLocalIsoDate } from "./dates";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { disable as disableAutostart, enable as enableAutostart, isEnabled as isAutostartEnabled } from "@tauri-apps/plugin-autostart";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { extractTagsFromContent } from "./tags";
import type {
  ActionItemInput,
  AiProviderKind,
  AppSettings,
  CompleteShutdownResult,
  ExtractedMeetingResponse,
  FocusSnapshot,
  GeneratedStandupResult,
  HealthStatus,
  HotkeyStatus,
  MeetingNoteRecord,
  MorningCarryOverPayload,
  OnboardingSteps,
  ObsidianSyncRecord,
  ObsidianSyncReport,
  PolishedMessageResult,
  PrioritiesPayload,
  Priority,
  SearchLogsParams,
  SettingsPatch,
  ShutdownPrompt,
  ShutdownReviewInfo,
  ShutdownSummary,
  StandupBragDoc,
  WorkLog,
} from "./types";

const PREVIEW_STORAGE_KEY = "workpulse_browser_preview_v5";

interface PreviewStore {
  nextId: number;
  priorities: Priority[];
  logs: WorkLog[];
  standups: StandupBragDoc[];
  meetings: MeetingNoteRecord[];
  reviews?: ShutdownReviewInfo[];
  hasGroqKey: boolean;
  hasGeminiKey: boolean;
  settings: Omit<
    AppSettings,
    "workdayDate" | "hotkeyStatus" | "hasGroqKey" | "hasGeminiKey"
  >;
}

let browserFocusState: FocusSnapshot = {
  sessionId: null,
  priorityId: null,
  priorityTitle: null,
  plannedMinutes: 45,
  accumulatedActiveSeconds: 0,
  remainingSeconds: 45 * 60,
  status: "idle",
  pauseReason: null,
  pendingRecovery: null,
};
let browserFocusTimer: number | null = null;

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function computeBrowserWorkdayDate(cutoff = "04:00"): string {
  const [hStr, mStr] = cutoff.split(":");
  const cutoffMins = (Number(hStr) || 4) * 60 + (Number(mStr) || 0);
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  if (nowMins < cutoffMins) {
    now.setDate(now.getDate() - 1);
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function loadPreviewStore(): PreviewStore {
  const raw = localStorage.getItem(PREVIEW_STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as PreviewStore;
    } catch {
      // fall through to seed
    }
  }
  const today = computeBrowserWorkdayDate("04:00");
  const nowIso = new Date().toISOString();
  const seeded: PreviewStore = {
    nextId: 20,
    priorities: [
      {
        id: 1,
        title: "Finalize Auth API & token refresh tests",
        status: "todo",
        targetDate: today,
        sortOrder: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 2,
        title: "Review PR payment gateway & webhook signature",
        status: "done",
        targetDate: today,
        sortOrder: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    logs: [
      {
        id: 1,
        content: "Token refresh refactor completed, all unit tests passing #win",
        tags: ["#win"],
        priorityId: 1,
        priorityTitle: "Finalize Auth API & token refresh tests",
        workdayDate: today,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 2,
        content: "Backend sync: agreed on 15m Redis TTL for session tokens #meeting",
        tags: ["#meeting"],
        priorityId: null,
        priorityTitle: null,
        workdayDate: today,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    standups: [],
    meetings: [],
    hasGroqKey: false,
    hasGeminiKey: false,
    settings: {
      workStart: "09:00",
      workEnd: "17:30",
      workdayCutoffHour: "04:00",
      shutdownReminderTime: "17:30",
      hotkey: "Ctrl+Alt+Space",
      focusMinutes: 45,
      idleThresholdMinutes: 5,
      waterReminderEnabled: false,
      eyeRestEnabled: false,
      aiProvider: "none",
      aiPrivacyAcknowledged: false,
      groqModel: "llama-3.3-70b-versatile",
      geminiModel: "gemini-2.5-flash",
      ollamaUrl: "http://localhost:11434",
      ollamaModel: "qwen2.5:3b",
      obsidianSyncEnabled: false,
      obsidianVaultPath: "",
      obsidianSubfolder: "WorkPulse",
      theme: "dark",
    },
  };
  localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

const TODAY_FULL = "Today already has 3 open priorities. Finish or park one first.";

function openPriorities(store: PreviewStore, date: string): number {
  return store.priorities.filter((p) => p.targetDate === date && p.status === "todo").length;
}

function savePreviewStore(store: PreviewStore, scope: string) {
  localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(store));
  window.dispatchEvent(new CustomEvent("workpulse:data-changed", { detail: { scope } }));
}

function emitBrowserFocusTick() {
  window.dispatchEvent(
    new CustomEvent("workpulse:focus-tick", { detail: { ...browserFocusState } })
  );
}

function ensureBrowserTicker() {
  if (browserFocusTimer !== null) return;
  browserFocusTimer = window.setInterval(() => {
    if (browserFocusState.status !== "running") return;
    browserFocusState.accumulatedActiveSeconds += 1;
    browserFocusState.remainingSeconds = Math.max(
      0,
      browserFocusState.plannedMinutes * 60 - browserFocusState.accumulatedActiveSeconds
    );
    if (browserFocusState.remainingSeconds === 0) {
      const store = loadPreviewStore();
      browserFocusState = {
        sessionId: null,
        priorityId: null,
        priorityTitle: null,
        plannedMinutes: store.settings.focusMinutes,
        accumulatedActiveSeconds: 0,
        remainingSeconds: store.settings.focusMinutes * 60,
        status: "idle",
        pauseReason: null,
        pendingRecovery: null,
      };
    }
    emitBrowserFocusTick();
  }, 1000);
}

export async function subscribeDataChanged(
  onChange: (scope: string) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string }>).detail;
      onChange(detail?.scope ?? "all");
    };
    window.addEventListener("workpulse:data-changed", handler);
    return () => window.removeEventListener("workpulse:data-changed", handler);
  }
  return listen<{ scope: string }>("data:changed", (event) => {
    onChange(event.payload?.scope ?? "all");
  });
}

export async function subscribeFocusTick(
  onTick: (snapshot: FocusSnapshot) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    const handler = (ev: Event) => {
      onTick((ev as CustomEvent<FocusSnapshot>).detail);
    };
    window.addEventListener("workpulse:focus-tick", handler);
    return () => window.removeEventListener("workpulse:focus-tick", handler);
  }
  return listen<FocusSnapshot>("focus:tick", (event) => {
    onTick(event.payload);
  });
}

// --- System ---

export async function healthCheck(): Promise<HealthStatus> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    return {
      appVersion: "0.2.0 (browser preview)",
      dbConnected: false,
      dbPath: "Browser preview (localStorage) — run via Tauri for local SQLite",
      settingsCount: 20,
      logsCount: store.logs.length,
      prioritiesCount: store.priorities.length,
    };
  }
  return invoke<HealthStatus>("health_check");
}

export async function sendTestNotification(): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("Windows notifications are only available in the Tauri desktop app.");
  }
  await invoke("send_test_notification");
}

export async function toggleQuickCapture(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("toggle_quick_capture");
}

export async function hideQuickCapture(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("hide_quick_capture");
}

// --- Priorities ---

export async function listPriorities(workdayDate?: string): Promise<PrioritiesPayload> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const effective = workdayDate || computeBrowserWorkdayDate(store.settings.workdayCutoffHour);
    return {
      workdayDate: effective,
      today: store.priorities.filter(
        (p) => p.targetDate === effective && (p.status === "todo" || p.status === "done")
      ),
      parked: store.priorities.filter((p) => p.status === "parked"),
    };
  }
  return invoke<PrioritiesPayload>("list_priorities", { workdayDate: workdayDate ?? null });
}

export async function createPriority(title: string, targetDate?: string): Promise<Priority> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const effective = targetDate || computeBrowserWorkdayDate(store.settings.workdayCutoffHour);
    if (openPriorities(store, effective) >= 3) throw new Error(TODAY_FULL);
    const now = new Date().toISOString();
    const item: Priority = {
      id: store.nextId++,
      title: title.trim(),
      status: "todo",
      targetDate: effective,
      sortOrder: store.nextId,
      createdAt: now,
      updatedAt: now,
    };
    store.priorities.push(item);
    savePreviewStore(store, "priorities");
    return item;
  }
  return invoke<Priority>("create_priority", { title, targetDate: targetDate ?? null });
}

export async function updatePriority(id: number, title: string): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const item = store.priorities.find((p) => p.id === id);
    if (item) {
      item.title = title.trim();
      item.updatedAt = new Date().toISOString();
      savePreviewStore(store, "priorities");
    }
    return;
  }
  await invoke("update_priority", { id, title });
}

export async function togglePriority(id: number): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const item = store.priorities.find((p) => p.id === id);
    if (item && item.status !== "parked") {
      if (item.status === "done" && openPriorities(store, item.targetDate) >= 3) throw new Error(TODAY_FULL);
      item.status = item.status === "done" ? "todo" : "done";
      item.updatedAt = new Date().toISOString();
      savePreviewStore(store, "priorities");
    }
    return;
  }
  await invoke("toggle_priority", { id });
}

export async function parkPriority(id: number): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const item = store.priorities.find((p) => p.id === id);
    if (item) {
      item.status = "parked";
      item.updatedAt = new Date().toISOString();
      savePreviewStore(store, "priorities");
    }
    return;
  }
  await invoke("park_priority", { id });
}

export async function promotePriority(id: number, targetDate?: string): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const effective = targetDate || computeBrowserWorkdayDate(store.settings.workdayCutoffHour);
    if (openPriorities(store, effective) >= 3) throw new Error(TODAY_FULL);
    const item = store.priorities.find((p) => p.id === id);
    if (item) {
      item.status = "todo";
      item.targetDate = effective;
      item.updatedAt = new Date().toISOString();
      savePreviewStore(store, "priorities");
    }
    return;
  }
  await invoke("promote_priority", { id, targetDate: targetDate ?? null });
}

export async function deletePriority(id: number): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    previewTrash.set(`priority:${id}`, store.priorities.find((p) => p.id === id));
    store.priorities = store.priorities.filter((p) => p.id !== id);
    savePreviewStore(store, "priorities");
    return;
  }
  await invoke("delete_priority", { id });
}

// --- Work Logs ---

export async function listLogs(workdayDate?: string, tagFilter?: string): Promise<WorkLog[]> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const effective = workdayDate || computeBrowserWorkdayDate(store.settings.workdayCutoffHour);
    return store.logs
      .filter((l) => l.workdayDate === effective)
      .filter((l) => !tagFilter || tagFilter === "all" || l.tags.includes(tagFilter))
      .sort((a, b) => b.id - a.id);
  }
  return invoke<WorkLog[]>("list_logs", {
    workdayDate: workdayDate ?? null,
    tagFilter: tagFilter ?? null,
  });
}

export async function createLog(params: {
  content: string;
  tags?: string[];
  priorityId?: number | null;
  workdayDate?: string;
}): Promise<WorkLog> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const effective =
      params.workdayDate || computeBrowserWorkdayDate(store.settings.workdayCutoffHour);
    const mergedTags = Array.from(
      new Set([...extractTagsFromContent(params.content), ...(params.tags ?? [])])
    );
    const linked = store.priorities.find((p) => p.id === params.priorityId) ?? null;
    const now = new Date().toISOString();
    const created: WorkLog = {
      id: store.nextId++,
      content: params.content.trim(),
      tags: mergedTags,
      priorityId: linked?.id ?? null,
      priorityTitle: linked?.title ?? null,
      workdayDate: effective,
      createdAt: now,
      updatedAt: now,
    };
    store.logs.unshift(created);
    savePreviewStore(store, "logs");
    return created;
  }
  return invoke<WorkLog>("create_log", {
    content: params.content,
    tags: params.tags ?? null,
    priorityId: params.priorityId ?? null,
    workdayDate: params.workdayDate ?? null,
  });
}

export async function updateLog(params: {
  id: number;
  content: string;
  tags?: string[];
  priorityId?: number | null;
}): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const item = store.logs.find((l) => l.id === params.id);
    if (item) {
      item.content = params.content.trim();
      item.tags = Array.from(
        new Set([...extractTagsFromContent(params.content), ...(params.tags ?? [])])
      );
      item.priorityId = params.priorityId ?? null;
      item.priorityTitle =
        store.priorities.find((p) => p.id === params.priorityId)?.title ?? null;
      item.updatedAt = new Date().toISOString();
      savePreviewStore(store, "logs");
    }
    return;
  }
  await invoke("update_log", {
    id: params.id,
    content: params.content,
    tags: params.tags ?? null,
    priorityId: params.priorityId ?? null,
  });
}

export async function deleteLog(id: number): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    previewTrash.set(`log:${id}`, store.logs.find((l) => l.id === id));
    store.logs = store.logs.filter((l) => l.id !== id);
    savePreviewStore(store, "logs");
    return;
  }
  await invoke("delete_log", { id });
}

export async function searchLogs(params: SearchLogsParams): Promise<WorkLog[]> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const q = (params.query ?? "").trim().toLowerCase();
    return store.logs
      .filter((l) => !q || l.content.toLowerCase().includes(q) || l.tags.some((t) => t.includes(q)))
      .filter((l) => !params.tagFilter || params.tagFilter === "all" || l.tags.includes(params.tagFilter))
      .filter((l) => !params.dateFrom || l.workdayDate >= params.dateFrom)
      .filter((l) => !params.dateTo || l.workdayDate <= params.dateTo)
      .sort((a, b) => b.id - a.id);
  }
  return invoke<WorkLog[]>("search_logs", {
    query: params.query ?? null,
    tagFilter: params.tagFilter ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
  });
}

// --- Focus Timer ---

export async function getFocusState(): Promise<FocusSnapshot> {
  if (!isTauriRuntime()) {
    return { ...browserFocusState };
  }
  return invoke<FocusSnapshot>("get_focus_state");
}

export async function startFocus(priorityId?: number | null, minutes?: number): Promise<FocusSnapshot> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const mins = minutes ?? store.settings.focusMinutes;
    const priority = store.priorities.find((p) => p.id === priorityId) ?? null;
    browserFocusState = {
      sessionId: store.nextId++,
      priorityId: priority?.id ?? null,
      priorityTitle: priority?.title ?? null,
      plannedMinutes: mins,
      accumulatedActiveSeconds: 0,
      remainingSeconds: mins * 60,
      status: "running",
      pauseReason: null,
      pendingRecovery: null,
    };
    ensureBrowserTicker();
    emitBrowserFocusTick();
    return { ...browserFocusState };
  }
  return invoke<FocusSnapshot>("start_focus", {
    priorityId: priorityId ?? null,
    minutes: minutes ?? null,
  });
}

export async function pauseFocus(): Promise<FocusSnapshot> {
  if (!isTauriRuntime()) {
    if (browserFocusState.status === "running") {
      browserFocusState.status = "paused";
      browserFocusState.pauseReason = "manual";
      emitBrowserFocusTick();
    }
    return { ...browserFocusState };
  }
  return invoke<FocusSnapshot>("pause_focus");
}

export async function resumeFocus(): Promise<FocusSnapshot> {
  if (!isTauriRuntime()) {
    if (browserFocusState.status === "paused") {
      browserFocusState.status = "running";
      browserFocusState.pauseReason = null;
      ensureBrowserTicker();
      emitBrowserFocusTick();
    }
    return { ...browserFocusState };
  }
  return invoke<FocusSnapshot>("resume_focus");
}

export async function stopFocus(completed: boolean): Promise<FocusSnapshot> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    browserFocusState = {
      sessionId: null,
      priorityId: null,
      priorityTitle: null,
      plannedMinutes: store.settings.focusMinutes,
      accumulatedActiveSeconds: 0,
      remainingSeconds: store.settings.focusMinutes * 60,
      status: "idle",
      pauseReason: null,
      pendingRecovery: null,
    };
    emitBrowserFocusTick();
    return { ...browserFocusState };
  }
  return invoke<FocusSnapshot>("stop_focus", { completed });
}

export async function recoverInterruptedFocus(
  sessionId: number,
  action: "resume" | "complete" | "discard"
): Promise<FocusSnapshot> {
  if (!isTauriRuntime()) {
    browserFocusState.pendingRecovery = null;
    if (action === "resume") {
      browserFocusState.status = "running";
    }
    emitBrowserFocusTick();
    return { ...browserFocusState };
  }
  return invoke<FocusSnapshot>("recover_interrupted_focus", { sessionId, action });
}

// --- AI Standup, Meeting Extractor & Message Polisher ---

export async function generateStandup(params: {
  kind: "standup" | "brag";
  periodStart: string;
  periodEnd: string;
  rawInput: string;
}): Promise<GeneratedStandupResult> {
  if (!isTauriRuntime()) {
    throw new Error(
      "AI Provider is available in the Tauri desktop app. Use 'Offline Template' in browser preview."
    );
  }
  return invoke<GeneratedStandupResult>("generate_standup", params);
}

export async function extractMeetingNotes(params: {
  title: string;
  meetingDate: string;
  rawText: string;
}): Promise<ExtractedMeetingResponse> {
  if (!isTauriRuntime()) {
    throw new Error(
      "AI extraction is available in the Tauri desktop app. Use 'Offline' in browser preview."
    );
  }
  return invoke<ExtractedMeetingResponse>("extract_meeting_notes", params);
}

export async function polishMessage(params: {
  draft: string;
  tone: string;
  lang: string;
}): Promise<PolishedMessageResult> {
  if (!isTauriRuntime()) {
    throw new Error("Message Polisher AI is available in the Tauri desktop app.");
  }
  return invoke<PolishedMessageResult>("polish_message", params);
}

export async function testAiConnection(providerOverride?: AiProviderKind): Promise<string> {
  if (!isTauriRuntime()) {
    return "AI connection test is available in the Tauri desktop app.";
  }
  return invoke<string>("test_ai_connection", {
    providerOverride: providerOverride ?? null,
  });
}

export async function saveStandupBrag(params: {
  id?: number | null;
  kind: "standup" | "brag";
  title: string;
  periodStart: string;
  periodEnd: string;
  contentMd: string;
  sourceLogIds: number[];
}): Promise<StandupBragDoc> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const now = new Date().toISOString();
    if (params.id) {
      const existing = store.standups.find((s) => s.id === params.id);
      if (existing) {
        existing.kind = params.kind;
        existing.title = params.title;
        existing.periodStart = params.periodStart;
        existing.periodEnd = params.periodEnd;
        existing.contentMd = params.contentMd;
        existing.sourceLogIds = params.sourceLogIds;
        existing.updatedAt = now;
        savePreviewStore(store, "standup");
        return existing;
      }
    }
    const created: StandupBragDoc = {
      id: store.nextId++,
      kind: params.kind,
      title: params.title,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      contentMd: params.contentMd,
      sourceLogIds: params.sourceLogIds,
      createdAt: now,
      updatedAt: now,
    };
    store.standups.unshift(created);
    savePreviewStore(store, "standup");
    return created;
  }
  return invoke<StandupBragDoc>("save_standup_brag", {
    id: params.id ?? null,
    kind: params.kind,
    title: params.title,
    periodStart: params.periodStart,
    periodEnd: params.periodEnd,
    contentMd: params.contentMd,
    sourceLogIds: params.sourceLogIds,
  });
}

export async function listStandupBrags(): Promise<StandupBragDoc[]> {
  if (!isTauriRuntime()) {
    return loadPreviewStore().standups;
  }
  return invoke<StandupBragDoc[]>("list_standup_brags");
}

export async function deleteStandupBrag(id: number): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    previewTrash.set(`standup:${id}`, store.standups.find((s) => s.id === id));
    store.standups = store.standups.filter((s) => s.id !== id);
    savePreviewStore(store, "standup");
    return;
  }
  await invoke("delete_standup_brag", { id });
}

// --- Meeting Notes ---

export async function saveMeetingNote(params: {
  id?: number | null;
  title: string;
  meetingDate: string;
  rawInput: string;
  tldr: string;
  decisions: string[];
  followUpDraft: string;
  actionItems: ActionItemInput[];
}): Promise<MeetingNoteRecord> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const now = new Date().toISOString();
    const meetingId = params.id ?? store.nextId++;
    const items = params.actionItems.map((it) => ({
      id: store.nextId++,
      meetingId,
      task: it.task,
      pic: it.pic || "not mentioned",
      deadline: it.deadline || "not mentioned",
      isMine: it.isMine,
      promotedPriorityId: it.promotedPriorityId ?? null,
      done: false,
    }));
    const record: MeetingNoteRecord = {
      id: meetingId,
      title: params.title.trim(),
      meetingDate: params.meetingDate,
      rawInput: params.rawInput,
      tldr: params.tldr,
      decisions: params.decisions,
      followUpDraft: params.followUpDraft,
      actionItems: items,
      createdAt: now,
      updatedAt: now,
    };
    const idx = store.meetings.findIndex((m) => m.id === meetingId);
    if (idx >= 0) store.meetings[idx] = record;
    else store.meetings.unshift(record);
    savePreviewStore(store, "meetings");
    return record;
  }
  return invoke<MeetingNoteRecord>("save_meeting_note", {
    id: params.id ?? null,
    title: params.title,
    meetingDate: params.meetingDate,
    rawInput: params.rawInput,
    tldr: params.tldr,
    decisions: params.decisions,
    followUpDraft: params.followUpDraft,
    actionItems: params.actionItems,
  });
}

export async function listMeetingNotes(query?: string): Promise<MeetingNoteRecord[]> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const q = (query ?? "").trim().toLowerCase();
    return store.meetings.filter(
      (m) =>
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.tldr.toLowerCase().includes(q) ||
        m.rawInput.toLowerCase().includes(q)
    );
  }
  return invoke<MeetingNoteRecord[]>("list_meeting_notes", { query: query ?? null });
}

export async function promoteActionItem(actionItemId: number): Promise<number> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const found = store.meetings.flatMap((m) => m.actionItems).find((a) => a.id === actionItemId);
    if (!found) throw new Error("Action item not found.");
    if (store.priorities.some((p) => p.id === found.promotedPriorityId)) {
      throw new Error("This action item is already in your priorities.");
    }
    const created = await createPriority(found.task);
    const updated = loadPreviewStore();
    for (const a of updated.meetings.flatMap((m) => m.actionItems)) {
      if (a.id === actionItemId) Object.assign(a, { promotedPriorityId: created.id, isMine: true });
    }
    savePreviewStore(updated, "meetings");
    return created.id;
  }
  return invoke<number>("promote_action_item", { actionItemId });
}

export async function deleteMeetingNote(id: number): Promise<void> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    previewTrash.set(`meeting:${id}`, store.meetings.find((m) => m.id === id));
    store.meetings = store.meetings.filter((m) => m.id !== id);
    savePreviewStore(store, "meetings");
    return;
  }
  await invoke("delete_meeting_note", { id });
}

// --- Settings & Hotkey ---

export async function getSettings(): Promise<AppSettings> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    return {
      ...store.settings,
      hasGroqKey: store.hasGroqKey,
      hasGeminiKey: store.hasGeminiKey,
      workdayDate: computeBrowserWorkdayDate(store.settings.workdayCutoffHour),
      hotkeyStatus: {
        shortcut: store.settings.hotkey,
        registered: true,
        error: null,
      },
    };
  }
  return invoke<AppSettings>("get_settings");
}

export async function updateSettings(patch: SettingsPatch): Promise<AppSettings> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    store.settings = { ...store.settings, ...patch };
    savePreviewStore(store, "settings");
    return getSettings();
  }
  return invoke<AppSettings>("update_settings", { patch });
}

export async function saveAiApiKey(
  provider: "groq" | "gemini",
  apiKey: string
): Promise<AppSettings> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    if (provider === "gemini") store.hasGeminiKey = Boolean(apiKey.trim());
    else store.hasGroqKey = Boolean(apiKey.trim());
    savePreviewStore(store, "settings");
    return getSettings();
  }
  return invoke<AppSettings>("save_ai_api_key", { provider, apiKey });
}

export async function deleteAiApiKey(provider: "groq" | "gemini"): Promise<AppSettings> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    if (provider === "gemini") store.hasGeminiKey = false;
    else store.hasGroqKey = false;
    savePreviewStore(store, "settings");
    return getSettings();
  }
  return invoke<AppSettings>("delete_ai_api_key", { provider });
}

export async function updateHotkey(shortcut: string): Promise<HotkeyStatus> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    store.settings.hotkey = shortcut.trim();
    savePreviewStore(store, "settings");
    return { shortcut: store.settings.hotkey, registered: true, error: null };
  }
  return invoke<HotkeyStatus>("update_hotkey", { shortcut });
}

// --- Obsidian Sync ---

export async function pickObsidianVault(): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("Native folder picker is available in the Tauri desktop app.");
  }
  const selected = await openDialog({
    directory: true,
    multiple: false,
    title: "Select Obsidian Vault Folder",
  });
  return typeof selected === "string" ? selected : null;
}

export async function syncObsidianDate(date?: string): Promise<ObsidianSyncReport> {
  if (!isTauriRuntime()) {
    return { written: 1, skippedUnchanged: 0, conflicts: [], errors: [] };
  }
  return invoke<ObsidianSyncReport>("sync_obsidian_date", { date: date ?? null });
}

export async function syncObsidianAll(): Promise<ObsidianSyncReport> {
  if (!isTauriRuntime()) {
    return { written: 2, skippedUnchanged: 0, conflicts: [], errors: [] };
  }
  return invoke<ObsidianSyncReport>("sync_obsidian_all");
}

export async function listObsidianSyncState(): Promise<ObsidianSyncRecord[]> {
  if (!isTauriRuntime()) return [];
  return invoke<ObsidianSyncRecord[]>("list_obsidian_sync_state");
}

export async function resolveObsidianConflict(params: {
  filePath: string;
  entityType: string;
  entityKey: string;
  strategy: "overwrite" | "conflict_copy" | "keep_obsidian";
}): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("resolve_obsidian_conflict", params);
}

// --- Shutdown Ritual & Morning Carry-Over ---

export async function subscribeShutdownPrompt(
  onPrompt: (prompt: ShutdownPrompt) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<ShutdownPrompt>("shutdown:prompt", (event) => onPrompt(event.payload));
}

export async function consumeShutdownPrompt(): Promise<ShutdownPrompt | null> {
  if (!isTauriRuntime()) return null;
  return invoke<ShutdownPrompt | null>("consume_shutdown_prompt");
}

export async function getShutdownSummary(date?: string): Promise<ShutdownSummary> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const effective = date || computeBrowserWorkdayDate(store.settings.workdayCutoffHour);
    const todayP = store.priorities.filter(
      (p) => p.targetDate === effective && (p.status === "todo" || p.status === "done")
    );
    const unfinished = todayP.filter((p) => p.status === "todo");
    return {
      workdayDate: effective,
      prioritiesDone: todayP.filter((p) => p.status === "done").length,
      prioritiesTotal: todayP.length,
      unfinishedPriorities: unfinished,
      logsCount: store.logs.filter((l) => l.workdayDate === effective).length,
      focusMinutesTotal: 45,
      existingReview: store.reviews?.find((r) => r.reviewDate === effective) ?? null,
      obsidianSyncEnabled: store.settings.obsidianSyncEnabled,
      obsidianTargetRelPath: `${store.settings.obsidianSubfolder}/Daily/${effective}.md`,
    };
  }
  return invoke<ShutdownSummary>("get_shutdown_summary", { date: date ?? null });
}

export async function completeShutdown(params: {
  date?: string;
  smallWin: string;
  reflection: string;
  /** Priorities ticked as finished; the rest are offered again the next morning. */
  doneIds: number[];
}): Promise<CompleteShutdownResult> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const review = {
      reviewDate: params.date || computeBrowserWorkdayDate(store.settings.workdayCutoffHour),
      smallWin: params.smallWin.trim(),
      reflection: params.reflection.trim(),
    };
    store.reviews = [...(store.reviews ?? []).filter((r) => r.reviewDate !== review.reviewDate), review];
    for (const p of store.priorities) if (params.doneIds.includes(p.id)) p.status = "done";
    savePreviewStore(store, "priorities");
    return {
      review,
      obsidianReport: null,
      obsidianError: null,
    };
  }
  return invoke<CompleteShutdownResult>("complete_shutdown", {
    date: params.date ?? null,
    smallWin: params.smallWin,
    reflection: params.reflection,
    doneIds: params.doneIds,
  });
}

export async function skipShutdown(date?: string, reason?: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("skip_shutdown", { date: date ?? null, reason: reason ?? null });
}

export async function getMorningCarryover(): Promise<MorningCarryOverPayload | null> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    const today = computeBrowserWorkdayDate(store.settings.workdayCutoffHour);
    const unfinishedPriorities = store.priorities
      .filter((p) => p.targetDate < today && p.status === "todo")
      .sort((a, b) => b.targetDate.localeCompare(a.targetDate));
    const last = (store.reviews ?? [])
      .filter((r) => r.reviewDate < today)
      .sort((a, b) => b.reviewDate.localeCompare(a.reviewDate))[0];
    const note = last?.reflection ? { date: last.reviewDate, text: last.reflection } : null;
    return note || unfinishedPriorities.length > 0 ? { unfinishedPriorities, note } : null;
  }
  return invoke<MorningCarryOverPayload | null>("get_morning_carryover");
}

export async function getOnboardingSteps(): Promise<OnboardingSteps> {
  if (!isTauriRuntime()) {
    const store = loadPreviewStore();
    return {
      hasPriority: store.priorities.length > 0,
      hasLog: store.logs.length > 0,
      hasEndedDay: (store.reviews ?? []).length > 0,
    };
  }
  return invoke<OnboardingSteps>("get_onboarding_steps");
}

// --- Undo delete ---

export type DeletableKind = "priority" | "log" | "meeting" | "standup";

/** Deleted preview records, kept for undo while the page is open. */
const previewTrash = new Map<string, unknown>();

/** Brings a deleted item back. `parked`: today was full, so it went to the Parking Lot. */
export async function undoDelete(kind: DeletableKind, id: number): Promise<{ parked: boolean }> {
  if (!isTauriRuntime()) {
    const record = previewTrash.get(`${kind}:${id}`);
    if (!record) throw new Error("This item is no longer available to restore.");
    previewTrash.delete(`${kind}:${id}`);
    const store = loadPreviewStore();
    let parked = false;
    if (kind === "priority") {
      const item = record as Priority;
      parked = item.status === "todo" && openPriorities(store, item.targetDate) >= 3;
      store.priorities.push(parked ? { ...item, status: "parked" } : item);
      store.priorities.sort((a, b) => a.id - b.id);
      savePreviewStore(store, "priorities");
    } else if (kind === "log") {
      store.logs.push(record as WorkLog);
      savePreviewStore(store, "logs");
    } else if (kind === "meeting") {
      store.meetings.push(record as MeetingNoteRecord);
      store.meetings.sort((a, b) => b.id - a.id);
      savePreviewStore(store, "meetings");
    } else {
      store.standups.push(record as StandupBragDoc);
      store.standups.sort((a, b) => b.id - a.id);
      savePreviewStore(store, "standup");
    }
    return { parked };
  }
  return invoke<{ parked: boolean }>("undo_delete", { kind, id });
}

// --- Backup, Restore & Autostart ---

export async function exportDbBackup(): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("SQLite database backup is available in the Tauri desktop app.");
  }
  const today = toLocalIsoDate(new Date()).replace(/-/g, "");
  const dest = await saveDialog({
    title: "Save WorkPulse Database Backup",
    defaultPath: `workpulse-backup-${today}.db`,
    filters: [{ name: "SQLite Database", extensions: ["db"] }],
  });
  if (!dest) return null;
  return invoke<string>("export_db_backup", { destPath: dest });
}

/** Lets the user choose a backup. Nothing is changed until `restoreDbBackup`. */
export async function pickDbBackup(): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("SQLite database restore is available in the Tauri desktop app.");
  }
  const src = await openDialog({
    title: "Select WorkPulse Backup File (.db)",
    multiple: false,
    filters: [{ name: "SQLite Database", extensions: ["db"] }],
  });
  return typeof src === "string" ? src : null;
}

export async function restoreDbBackup(srcPath: string): Promise<void> {
  await invoke("restore_db_backup", { srcPath });
}

export async function getAutostartEnabled(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return isAutostartEnabled();
}

export async function setAutostartEnabled(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  if (enabled) await enableAutostart();
  else await disableAutostart();
  return isAutostartEnabled();
}
