import { describe, expect, test } from "vitest";
import { chooseProvider, minutesBetween, resolveInput, required, time } from "./settingInput";

describe("settings that save themselves", () => {
  test("a changed value is saved, trimmed", () => {
    expect(resolveInput(" qwen3 ", "qwen2.5", required)).toEqual({ value: "qwen3", save: true });
  });

  test("an unchanged value isn't saved again", () => {
    expect(resolveInput(" qwen3 ", "qwen3", required)).toEqual({ value: "qwen3", save: false });
  });

  test("an unusable value goes back to the saved one", () => {
    expect(resolveInput("  ", "qwen3", required)).toEqual({ value: "qwen3", save: false });
    expect(resolveInput("", "04:00", time)).toEqual({ value: "04:00", save: false });
    expect(resolveInput("", "45", minutesBetween(5, 180))).toEqual({ value: "45", save: false });
    expect(resolveInput("abc", "45", minutesBetween(5, 180))).toEqual({ value: "45", save: false });
  });

  test("minutes stay within their limits", () => {
    const parse = minutesBetween(5, 180);
    expect(resolveInput("2", "45", parse)).toEqual({ value: "5", save: true });
    expect(resolveInput("999", "45", parse)).toEqual({ value: "180", save: true });
    expect(resolveInput("30.6", "45", parse)).toEqual({ value: "31", save: true });
  });

  test("0 is kept where it means never", () => {
    expect(resolveInput("0", "5", minutesBetween(0, 60))).toEqual({ value: "0", save: true });
  });
});

describe("choosing an AI provider", () => {
  test("a cloud provider needs its own privacy consent", () => {
    expect(chooseProvider("gemini")).toEqual({ aiProvider: "gemini", aiPrivacyAcknowledged: false });
    expect(chooseProvider("groq")).toEqual({ aiProvider: "groq", aiPrivacyAcknowledged: false });
  });

  test("local or no AI doesn't", () => {
    expect(chooseProvider("ollama")).toEqual({ aiProvider: "ollama" });
    expect(chooseProvider("none")).toEqual({ aiProvider: "none" });
  });
});
