import { expect, test } from "vitest";
import { count } from "./count";

test("one thing is singular, everything else is plural", () => {
  expect(count(1, "item")).toBe("1 item");
  expect(count(0, "item")).toBe("0 items");
  expect(count(2, "item")).toBe("2 items");
});

test("takes an irregular plural", () => {
  expect(count(1, "entry", "entries")).toBe("1 entry");
  expect(count(3, "entry", "entries")).toBe("3 entries");
});
