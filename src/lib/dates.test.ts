import { expect, test } from "vitest";
import { toLocalIsoDate } from "./dates";

test("uses the local calendar day, not the UTC one", () => {
  // 01:30 local time on Dec 17: toISOString() would give Dec 16 in UTC+7.
  expect(toLocalIsoDate(new Date(2026, 11, 17, 1, 30))).toBe("2026-12-17");
});

test("pads month and day", () => {
  expect(toLocalIsoDate(new Date(2026, 0, 5, 12))).toBe("2026-01-05");
});
