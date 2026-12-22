import { describe, expect, test } from "vitest";
import { BLANK_MEETING, BLANK_STANDUP, markPromoted, meetingDraft, meetingHasContent, standupHasContent, unlinkMeeting, withGenerated } from "./editors";

const result = { kind: "brag" as const, outputMd: "new text", periodStart: "2026-12-16", periodEnd: "2026-12-22", autoTitle: "Weekly Brag" };
const generate = (from: Partial<typeof BLANK_STANDUP>) => withGenerated({ ...BLANK_STANDUP, ...from }, result);

describe("generating a summary", () => {
  test("never stays linked to the saved document that was open", () => {
    const next = generate({ docId: 5, title: "Monday standup", outputMd: "old text" });
    expect(next.docId).toBeNull();
    expect(next.title).toBe("Weekly Brag");
    expect(next.outputMd).toBe("new text");
  });

  test("keeps a title the user typed, but not an automatic one from before", () => {
    expect(generate({ title: "My own title" }).title).toBe("My own title");
    expect(generate({ title: "Daily Standup", autoTitle: "Daily Standup" }).title).toBe("Weekly Brag");
    expect(generate({ title: "  " }).title).toBe("Weekly Brag");
  });

  test("pins the period and type it was made for", () => {
    expect(generate({})).toMatchObject({ kind: "brag", periodStart: "2026-12-16", periodEnd: "2026-12-22" });
  });
});

test("new meetings start without a title", () => {
  expect(BLANK_MEETING.title).toBe("");
});

test("unlinking a meeting keeps its text and drops every database id", () => {
  const item = { persistedId: 3, promotedPriorityId: 8, task: "Call", pic: "Alex", deadline: "Friday", isMine: true };
  const next = unlinkMeeting({ ...BLANK_MEETING, id: 5, title: "Sync", actionItems: [item] });
  expect(next.id).toBeNull();
  expect(next.title).toBe("Sync");
  expect(next.actionItems).toEqual([{ task: "Call", pic: "Alex", deadline: "Friday", isMine: true }]);
});

test("only typed or generated text counts as content", () => {
  expect(meetingHasContent({ ...BLANK_MEETING, meetingDate: "2026-12-22" })).toBe(false);
  expect(meetingHasContent({ ...BLANK_MEETING, rawInput: "notes" })).toBe(true);
  expect(meetingHasContent({ ...BLANK_MEETING, decisions: [""] })).toBe(false);
  expect(standupHasContent({ ...BLANK_STANDUP, kind: "brag", excludedIds: [1] })).toBe(false);
  expect(standupHasContent({ ...BLANK_STANDUP, redacted: "x" })).toBe(true);
});

describe("marking an action item as promoted", () => {
  const item = (persistedId: number) => ({ persistedId, promotedPriorityId: null, task: "t", pic: "", deadline: "", isMine: false });
  const saved = { ...BLANK_MEETING, id: 1, title: "Sync", actionItems: [item(3), item(4)] };

  test("updates only that item and doesn't make a saved meeting look unsaved", () => {
    meetingDraft.load(saved);
    markPromoted(3, 8);
    const { value, unsaved } = meetingDraft.get();
    expect(value.actionItems.map((a) => a.promotedPriorityId)).toEqual([8, null]);
    expect(unsaved).toBe(false);
  });

  test("keeps other edits unsaved", () => {
    meetingDraft.load(saved);
    meetingDraft.patch({ title: "Sync 2" });
    markPromoted(3, 8);
    const { value, unsaved } = meetingDraft.get();
    expect(value.title).toBe("Sync 2");
    expect(value.actionItems[0].promotedPriorityId).toBe(8);
    expect(unsaved).toBe(true);
  });
});
