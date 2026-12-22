import { describe, expect, test } from "vitest";
import { extractTagsFromContent, getTagTone, splitLogTags } from "./tags";

test.each([
  ["#WIN", "success"],
  ["#blocker", "danger"],
  ["#task", "accent"],
  ["#meeting", "neutral"],
  ["#custom", "neutral"],
])("%s → %s", (tag, tone) => expect(getTagTone(tag)).toBe(tone));

describe("showing tags inside the log text", () => {
  test("marks tags where they were typed", () => {
    expect(splitLogTags("Fixed login #win with #API", ["#win", "#api"])).toEqual({
      parts: [{ text: "Fixed login " }, { text: "#win", tag: true }, { text: " with " }, { text: "#API", tag: true }],
      missing: [],
    });
  });

  test("leaves punctuation and things that aren't tags alone", () => {
    expect(splitLogTags("Done #win, see issue#4 and # 5", ["#win"]).parts).toEqual([
      { text: "Done " },
      { text: "#win", tag: true },
      { text: ", see issue#4 and # 5" },
    ]);
  });

  test("still shows a tag that isn't in the text", () => {
    expect(splitLogTags("Fixed login", ["#win"])).toEqual({ parts: [{ text: "Fixed login" }], missing: ["#win"] });
  });

  test("marks exactly the tags that saving a log finds", () => {
    const content = "#task a\n#blocker! x#no #two-words";
    const marked = splitLogTags(content, []).parts.filter((p) => p.tag).map((p) => p.text);
    expect(marked).toEqual(extractTagsFromContent(content));
  });
});
