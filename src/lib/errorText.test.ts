import { describe, expect, test, vi } from "vitest";
import { errorText } from "./errorText";

describe("errorText", () => {
  test.each([
    "Shortcut conflicts with another app or was rejected by the OS: taken",
    "Groq API key is not saved yet.",
    "Failed to connect to Ollama at http://localhost:11434. Make sure Ollama is running (refused).",
  ])("shows messages the user can act on: %s", (message) => {
    expect(errorText(message, "fallback")).toBe(message);
    expect(errorText(new Error(message), "fallback")).toBe(message);
  });

  test.each([
    "Database lock poisoned",
    "DB lock failed",
    "Failed querying work_logs: no such column: x",
    "Failed creating work log: database is locked",
    "Meeting note #3 not found: Query returned no rows",
  ])("replaces internal messages and logs them: %s", (message) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(errorText(message, "fallback")).toBe("fallback");
    expect(log).toHaveBeenCalledWith(message);
    log.mockRestore();
  });

  test("uses the fallback when there is no message", () => {
    expect(errorText("  ", "fallback")).toBe("fallback");
    expect(errorText(undefined, "fallback")).toBe("fallback");
  });
});
