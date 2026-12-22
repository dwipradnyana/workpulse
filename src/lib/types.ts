export interface HealthStatus {
  appVersion: string;
  dbConnected: boolean;
  dbPath: string;
  settingsCount: number;
  logsCount: number;
  prioritiesCount: number;
}

export type PriorityStatus = "todo" | "done" | "parked";

export interface Priority {
  id: number;
  title: string;
  status: PriorityStatus;
  targetDate: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PrioritiesPayload {
  workdayDate: string;
  today: Priority[];
  parked: Priority[];
}

export interface WorkLog {
  id: number;
  content: string;
  tags: string[];
  priorityId: number | null;
  priorityTitle: string | null;
  workdayDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface HotkeyStatus {
  shortcut: string;
  registered: boolean;
  error: string | null;
}

export type AiProviderKind = "none" | "groq" | "gemini" | "ollama";
export type ThemeMode = "dark" | "light" | "system";

export interface AppSettings {
  workStart: string;
  workEnd: string;
  workdayCutoffHour: string;
  shutdownReminderTime: string;
  hotkey: string;
  focusMinutes: number;
  idleThresholdMinutes: number;
  waterReminderEnabled: boolean;
  eyeRestEnabled: boolean;
  aiProvider: AiProviderKind;
  aiPrivacyAcknowledged: boolean;
  groqModel: string;
  geminiModel: string;
  ollamaUrl: string;
  ollamaModel: string;
  hasGroqKey: boolean;
  hasGeminiKey: boolean;
  obsidianSyncEnabled: boolean;
  obsidianVaultPath: string;
  obsidianSubfolder: string;
  theme: ThemeMode;
  workdayDate: string;
  hotkeyStatus: HotkeyStatus;
}

export interface SettingsPatch {
  workStart?: string;
  workEnd?: string;
  workdayCutoffHour?: string;
  shutdownReminderTime?: string;
  focusMinutes?: number;
  idleThresholdMinutes?: number;
  waterReminderEnabled?: boolean;
  eyeRestEnabled?: boolean;
  aiProvider?: AiProviderKind;
  aiPrivacyAcknowledged?: boolean;
  groqModel?: string;
  geminiModel?: string;
  ollamaUrl?: string;
  ollamaModel?: string;
  obsidianSyncEnabled?: boolean;
  obsidianVaultPath?: string;
  obsidianSubfolder?: string;
  theme?: ThemeMode;
}

export interface SearchLogsParams {
  query?: string;
  tagFilter?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface FocusRecoveryInfo {
  sessionId: number;
  priorityId: number | null;
  priorityTitle: string | null;
  plannedMinutes: number;
  accumulatedActiveSeconds: number;
  startedAt: string;
}

export interface FocusSnapshot {
  sessionId: number | null;
  priorityId: number | null;
  priorityTitle: string | null;
  plannedMinutes: number;
  accumulatedActiveSeconds: number;
  remainingSeconds: number;
  status: "idle" | "running" | "paused";
  pauseReason: string | null;
  pendingRecovery: FocusRecoveryInfo | null;
}

export interface StandupBragDoc {
  id: number;
  kind: "standup" | "brag";
  title: string;
  periodStart: string;
  periodEnd: string;
  contentMd: string;
  sourceLogIds: number[];
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedStandupResult {
  contentMd: string;
  provider: string;
  model: string;
}

export interface ExtractedActionItem {
  task: string;
  pic: string;
  deadline: string;
}

export interface ExtractedMeetingResponse {
  tldr: string;
  decisions: string[];
  actionItems: ExtractedActionItem[];
  followUpDraft: string;
  provider: string;
  model: string;
  retriesUsed: number;
}

export interface ActionItemRecord {
  id: number;
  meetingId: number;
  task: string;
  pic: string;
  deadline: string;
  isMine: boolean;
  promotedPriorityId: number | null;
  done: boolean;
}

export interface MeetingNoteRecord {
  id: number;
  title: string;
  meetingDate: string;
  rawInput: string;
  tldr: string;
  decisions: string[];
  followUpDraft: string;
  actionItems: ActionItemRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface ActionItemInput {
  task: string;
  pic: string;
  deadline: string;
  isMine: boolean;
  promotedPriorityId?: number | null;
}

export interface PolishedMessageResult {
  output: string;
  provider: string;
  model: string;
}

export interface SyncConflict {
  filePath: string;
  entityType: string;
  entityKey: string;
}

export interface ObsidianSyncReport {
  written: number;
  skippedUnchanged: number;
  conflicts: SyncConflict[];
  errors: string[];
}

export interface ObsidianSyncRecord {
  filePath: string;
  entityType: string;
  entityKey: string;
  syncedAt: string;
}

export interface ShutdownReviewInfo {
  reviewDate: string;
  smallWin: string;
  reflection: string;
}

export interface ShutdownSummary {
  workdayDate: string;
  prioritiesDone: number;
  prioritiesTotal: number;
  unfinishedPriorities: Priority[];
  logsCount: number;
  focusMinutesTotal: number;
  existingReview: ShutdownReviewInfo | null;
  obsidianSyncEnabled: boolean;
  obsidianTargetRelPath: string;
}

export interface CompleteShutdownResult {
  review: ShutdownReviewInfo;
  obsidianReport: ObsidianSyncReport | null;
  /** Set when the review was saved but the Obsidian mirror could not be written. */
  obsidianError: string | null;
}

export interface MorningCarryOverPayload {
  /** Every unfinished priority from before today, newest day first. */
  unfinishedPriorities: Priority[];
  /** The note left at the end of the last workday. */
  note: { date: string; text: string } | null;
}

/** First steps the user has ever taken. */
export interface OnboardingSteps {
  hasPriority: boolean;
  hasLog: boolean;
  hasEndedDay: boolean;
}

export interface ShutdownPrompt {
  date: string;
  /** The user asked for it (tray menu), as opposed to the daily reminder. */
  openNow: boolean;
}

export type CockpitTab = "today" | "ai" | "meetings" | "history" | "obsidian" | "settings";
