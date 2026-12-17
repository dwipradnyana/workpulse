import { expect, test } from "vitest";
import { getTagTone } from "./tags";

test.each([
  ["#WIN", "success"],
  ["#blocker", "danger"],
  ["#task", "accent"],
  ["#meeting", "neutral"],
  ["#custom", "neutral"],
])("%s → %s", (tag, tone) => expect(getTagTone(tag)).toBe(tone));
