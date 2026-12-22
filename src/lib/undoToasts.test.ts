import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createUndoToasts, UNDO_SECONDS } from "./undoToasts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const messages = (t: ReturnType<typeof createUndoToasts>) => t.get().map((x) => x.message);

describe("undo toasts", () => {
  test("undo runs once and closes the toast", async () => {
    const toasts = createUndoToasts();
    const undo = vi.fn().mockResolvedValue(undefined);
    toasts.show("Log deleted", undo);
    const { id } = toasts.get()[0];
    await Promise.all([toasts.undo(id), toasts.undo(id)]);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(toasts.get()).toEqual([]);
  });

  test("deleting several items quickly keeps an undo for each", async () => {
    const toasts = createUndoToasts();
    const first = vi.fn();
    toasts.show("one", first);
    toasts.show("two", vi.fn());
    expect(messages(toasts)).toEqual(["one", "two"]);
    await toasts.undo(toasts.get()[0].id);
    expect(first).toHaveBeenCalled();
    expect(messages(toasts)).toEqual(["two"]);
  });

  test("a toast goes away after the time limit, but not while paused", () => {
    const toasts = createUndoToasts();
    toasts.show("one", vi.fn());
    toasts.pause();
    vi.advanceTimersByTime(UNDO_SECONDS * 3000);
    expect(messages(toasts)).toEqual(["one"]);
    toasts.resume();
    vi.advanceTimersByTime(UNDO_SECONDS * 1000);
    expect(toasts.get()).toEqual([]);
  });

  test("a message returned by undo, or its error, is shown without an undo button", async () => {
    const toasts = createUndoToasts();
    toasts.show("one", async () => "Moved to the Parking Lot.");
    await toasts.undo(toasts.get()[0].id);
    expect(toasts.get()[0]).toMatchObject({ message: "Moved to the Parking Lot.", canUndo: false });
    toasts.clear();
    toasts.show("two", async () => { throw new Error("Disk full"); });
    await toasts.undo(toasts.get()[0].id);
    expect(toasts.get()[0].message).toContain("Disk full");
  });

  test("Tauri errors, which are plain strings, are shown too", async () => {
    const toasts = createUndoToasts();
    toasts.show("one", () => Promise.reject("Nothing to undo."));
    await toasts.undo(toasts.get()[0].id);
    expect(toasts.get()[0].message).toContain("Nothing to undo.");
  });
});
