import { expect, test } from "vitest";
import { formatDate, formatDateRange, formatDateTime, formatLogTime, formatWorkdayLabel, toLocalIsoDate } from "./dates";

test("uses the local calendar day, not the UTC one", () => {
  // 01:30 local time on Dec 17: toISOString() would give Dec 16 in UTC+7.
  expect(toLocalIsoDate(new Date(2026, 11, 17, 1, 30))).toBe("2026-12-17");
});

test("pads month and day", () => {
  expect(toLocalIsoDate(new Date(2026, 0, 5, 12))).toBe("2026-01-05");
});

test("headings show the weekday, lists the short date", () => {
  expect(formatWorkdayLabel("2026-12-22")).toBe("Tuesday, Dec 22, 2026");
  expect(formatDate("2026-12-22")).toBe("Dec 22, 2026");
  expect(formatDate("someday")).toBe("someday");
});

test("a range repeats only what differs", () => {
  expect(formatDateRange("2026-12-22", "2026-12-22")).toBe("Dec 22, 2026");
  expect(formatDateRange("2026-11-30", "2026-12-06")).toBe("Nov 30 – Dec 6, 2026");
  expect(formatDateRange("2026-12-28", "2027-01-03")).toBe("Dec 28, 2026 – Jan 3, 2027");
});

test("stored UTC times are shown in local time", () => {
  const local = new Date(Date.UTC(2026, 11, 22, 10, 26));
  const time = `${String(local.getHours()).padStart(2, "0")}:${String(local.getMinutes()).padStart(2, "0")}`;
  expect(formatLogTime("2026-12-22 10:26:00")).toBe(time);
  expect(formatDateTime("2026-12-22 10:26:00")).toBe(`${formatDate(toLocalIsoDate(local))}, ${time}`);
});

test("midnight is 00, not 24", () => {
  expect(formatLogTime(new Date(2026, 11, 22, 0, 5).toISOString())).toBe("00:05");
});
