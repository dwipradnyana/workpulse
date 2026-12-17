import { expect, test } from "vitest";
import { readCachedTheme } from "./theme";

test("no storage → dark", () => expect(readCachedTheme(null)).toBe("dark"));
test("cached light", () => expect(readCachedTheme({ getItem: () => "light" })).toBe("light"));
test("invalid value → dark", () => expect(readCachedTheme({ getItem: () => "blue" })).toBe("dark"));
test("throwing storage → dark", () =>
  expect(
    readCachedTheme({
      getItem: () => {
        throw new Error("denied");
      },
    }),
  ).toBe("dark"));
