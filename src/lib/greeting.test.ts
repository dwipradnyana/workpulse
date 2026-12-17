import { expect, test } from "vitest";
import { getGreeting } from "./greeting";

const at = (h: number, m: number) => new Date(2026, 11, 17, h, m);

test.each([
  [4, 59, "Good evening"],
  [5, 0, "Good morning"],
  [11, 59, "Good morning"],
  [12, 0, "Good afternoon"],
  [17, 59, "Good afternoon"],
  [18, 0, "Good evening"],
])("%i:%i → %s", (h, m, expected) => {
  expect(getGreeting(at(h, m))).toBe(expected);
});
