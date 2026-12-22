import { browserStorage, createDraft } from "./drafts";

// --- Meeting notes ---

export interface EditableActionItem {
  persistedId?: number;
  promotedPriorityId?: number | null;
  task: string;
  pic: string;
  deadline: string;
  isMine: boolean;
}

export interface MeetingEditor {
  /** The saved meeting being edited, if any. */
  id: number | null;
  title: string;
  /** Empty means today. */
  meetingDate: string;
  rawInput: string;
  tldr: string;
  decisions: string[];
  actionItems: EditableActionItem[];
  followUpDraft: string;
  sourceLabel: string;
}

export const BLANK_MEETING: MeetingEditor = {
  id: null,
  title: "",
  meetingDate: "",
  rawInput: "",
  tldr: "",
  decisions: [],
  actionItems: [],
  followUpDraft: "",
  sourceLabel: "",
};

export function meetingHasOutput(m: MeetingEditor): boolean {
  return Boolean(
    m.tldr.trim() ||
      m.followUpDraft.trim() ||
      m.decisions.some((d) => d.trim()) ||
      m.actionItems.some((a) => a.task.trim()),
  );
}

export function meetingHasContent(m: MeetingEditor): boolean {
  return Boolean(m.title.trim() || m.rawInput.trim()) || meetingHasOutput(m);
}

/** Keeps the text but forgets the saved record, so saving creates a new one. */
export function unlinkMeeting(m: MeetingEditor): MeetingEditor {
  return {
    ...m,
    id: null,
    actionItems: m.actionItems.map(({ task, pic, deadline, isMine }) => ({ task, pic, deadline, isMine })),
  };
}

export const meetingDraft = createDraft<MeetingEditor>({
  key: "wp.draft.meeting",
  blank: BLANK_MEETING,
  hasContent: meetingHasContent,
  storage: browserStorage(),
});

/** Records a promotion that is already in the database, so it isn't an unsaved change. */
export function markPromoted(actionItemId: number, priorityId: number): void {
  const mark = (m: MeetingEditor): MeetingEditor => ({
    ...m,
    actionItems: m.actionItems.map((a) =>
      a.persistedId === actionItemId ? { ...a, promotedPriorityId: priorityId } : a,
    ),
  });
  const { value, saved } = meetingDraft.snapshot();
  meetingDraft.restore({ value: mark(value), saved: mark(saved) });
}

// --- Standup & brag doc ---

export interface StandupEditor {
  /** The saved document being edited, if any. */
  docId: number | null;
  kind: "standup" | "brag";
  /** Empty means the default period for the kind, counted from today. */
  periodStart: string;
  periodEnd: string;
  /** Logs the user unticked. */
  excludedIds: number[];
  /** Input text edited by the user; null follows the selected logs. */
  redacted: string | null;
  title: string;
  /** The last title filled in automatically, so it can be replaced later. */
  autoTitle: string;
  outputMd: string;
}

export const BLANK_STANDUP: StandupEditor = {
  docId: null,
  kind: "standup",
  periodStart: "",
  periodEnd: "",
  excludedIds: [],
  redacted: null,
  title: "",
  autoTitle: "",
  outputMd: "",
};

export function standupHasContent(s: StandupEditor): boolean {
  return Boolean(s.title.trim() || s.outputMd.trim() || s.redacted?.trim());
}

/** Newly generated text is always a new document: it must not replace the saved one that was open. */
export function withGenerated(
  current: StandupEditor,
  result: Pick<StandupEditor, "kind" | "outputMd" | "periodStart" | "periodEnd" | "autoTitle">,
): StandupEditor {
  const typedTitle = current.docId === null && current.title.trim() && current.title !== current.autoTitle;
  return { ...current, ...result, docId: null, title: typedTitle ? current.title : result.autoTitle };
}

export const standupDraft = createDraft<StandupEditor>({
  key: "wp.draft.standup",
  blank: BLANK_STANDUP,
  hasContent: standupHasContent,
  storage: browserStorage(),
});

// --- Message polisher ---

export interface PolisherEditor {
  draft: string;
  tone: string;
  lang: "en" | "id";
  output: string;
}

export const polisherDraft = createDraft<PolisherEditor>({
  key: "wp.draft.polisher",
  blank: { draft: "", tone: "concise", lang: "en", output: "" },
  hasContent: (p) => Boolean(p.draft.trim() || p.output.trim()),
  storage: browserStorage(),
});

/** After a restore the database has other records under the same ids, so nothing may stay linked. */
export function unlinkAllDrafts(): void {
  meetingDraft.patch(unlinkMeeting);
  standupDraft.patch({ docId: null });
}
