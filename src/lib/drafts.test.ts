import { describe, expect, test, vi } from "vitest";
import { createDraft } from "./drafts";

interface Note {
  id: number | null;
  title: string;
  items: string[];
}

const blank: Note = { id: null, title: "", items: [] };

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const open = (storage: Parameters<typeof createDraft<Note>>[0]["storage"]) =>
  createDraft<Note>({ key: "note", blank, hasContent: (n) => n.title !== "" || n.items.length > 0, storage });

describe("createDraft", () => {
  test("unsaved text is still there after the app restarts", () => {
    const storage = memoryStorage();
    open(storage).patch({ title: "Sync", items: ["a"] });

    const reopened = open(storage).get();
    expect(reopened.value).toEqual({ id: null, title: "Sync", items: ["a"] });
    expect(reopened.unsaved).toBe(true);
    expect(reopened.stored).toBe(true);
  });

  test("saved work is not reopened next time, so it can't be overwritten by accident", () => {
    const storage = memoryStorage();
    const draft = open(storage);
    draft.patch({ title: "Sync" });
    draft.load({ id: 4, title: "Sync", items: [] });

    expect(draft.get().unsaved).toBe(false);
    expect(draft.get().value.id).toBe(4);
    expect(open(storage).get().value).toEqual(blank);
  });

  test("changes to a saved record count as unsaved until they are reverted", () => {
    const draft = open(memoryStorage());
    draft.load({ id: 4, title: "Sync", items: [] });
    draft.patch({ title: "Sync 2" });
    expect(draft.get().unsaved).toBe(true);
    draft.patch({ title: "Sync" });
    expect(draft.get().unsaved).toBe(false);
  });

  test("clearing all the text removes the stored copy", () => {
    const storage = memoryStorage();
    const draft = open(storage);
    draft.patch({ title: "secret" });
    draft.patch({ title: "" });
    expect(storage.data.size).toBe(0);
  });

  test("a snapshot brings back replaced work, including its unsaved state", () => {
    const storage = memoryStorage();
    const draft = open(storage);
    draft.patch({ title: "not saved yet" });
    const before = draft.snapshot();
    draft.load({ id: 9, title: "Other", items: [] });

    draft.restore(before);
    expect(draft.get().value.title).toBe("not saved yet");
    expect(draft.get().unsaved).toBe(true);
    expect(open(storage).get().value.title).toBe("not saved yet");
  });

  test("patch accepts a function so late results use the newest value", () => {
    const draft = open(memoryStorage());
    draft.patch({ items: ["a"] });
    draft.patch((v) => ({ items: [...v.items, "b"] }));
    expect(draft.get().value.items).toEqual(["a", "b"]);
  });

  test("subscribers are told about changes and get() is stable in between", () => {
    const draft = open(memoryStorage());
    const listener = vi.fn();
    const stop = draft.subscribe(listener);
    draft.patch({ title: "x" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(draft.get()).toBe(draft.get());
    stop();
    draft.patch({ title: "y" });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test.each(["{broken", "null", "[]", '{"value":{"title":5,"items":"x"}}'])("unreadable storage %s falls back to blank fields", (raw) => {
    expect(open(memoryStorage({ note: raw })).get().value).toEqual(blank);
  });

  test("a draft from an older version gets defaults for missing fields", () => {
    const raw = '{"value":{"title":"old","gone":1},"saved":{}}';
    expect(open(memoryStorage({ note: raw })).get().value).toEqual({ id: null, title: "old", items: [] });
  });

  test("keeps working in memory, and says so, when storage is full or missing", () => {
    const full = { ...memoryStorage(), setItem: () => { throw new Error("quota"); } };
    for (const storage of [full, null]) {
      const draft = open(storage);
      draft.patch({ title: "x" });
      expect(draft.get().value.title).toBe("x");
      expect(draft.get().stored).toBe(false);
    }
  });
});
