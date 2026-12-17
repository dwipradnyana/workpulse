import { describe, expect, test } from "vitest";
import {
  isSidebarToggleShortcut,
  toShortcutEvent,
  toggleSidebar,
  readSidebarPref,
  resolveSidebarCollapsed,
  writeSidebarPref,
} from "./sidebarPref";

const throwing = {
  getItem: () => {
    throw new Error("denied");
  },
  setItem: () => {
    throw new Error("denied");
  },
};
const store = (value: string | null) => ({ getItem: () => value });

describe("readSidebarPref", () => {
  test("defaults to expanded without storage", () => expect(readSidebarPref(null)).toBe(false));
  test("reads stored true", () => expect(readSidebarPref(store("true"))).toBe(true));
  test("garbage value means expanded", () => expect(readSidebarPref(store("garbage"))).toBe(false));
  test("throwing storage means expanded", () => expect(readSidebarPref(throwing)).toBe(false));
});

describe("writeSidebarPref", () => {
  test("swallows storage errors", () => {
    expect(() => writeSidebarPref(throwing, true)).not.toThrow();
  });
  test("writes 'true'/'false'", () => {
    const saved: Record<string, string> = {};
    writeSidebarPref({ setItem: (k, v) => (saved[k] = v) }, true);
    expect(saved["wp.sidebarCollapsed"]).toBe("true");
  });
});

describe("resolveSidebarCollapsed", () => {
  test("narrow window forces collapsed", () => expect(resolveSidebarCollapsed(false, 999)).toBe(true));
  test("1000px keeps preference", () => expect(resolveSidebarCollapsed(false, 1000)).toBe(false));
  test("wide window honours collapsed pref", () => expect(resolveSidebarCollapsed(true, 1400)).toBe(true));
});

describe("isSidebarToggleShortcut", () => {
  const base = { key: "b", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: { tagName: "DIV" } };
  test("Ctrl+B on page toggles", () => expect(isSidebarToggleShortcut(base)).toBe(true));
  test("uppercase B toggles", () => expect(isSidebarToggleShortcut({ ...base, key: "B" })).toBe(true));
  test("Cmd+B toggles", () => expect(isSidebarToggleShortcut({ ...base, ctrlKey: false, metaKey: true })).toBe(true));
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
    test(`ignored while typing in ${tagName}`, () =>
      expect(isSidebarToggleShortcut({ ...base, target: { tagName } })).toBe(false));
  }
  test("ignored in contenteditable", () =>
    expect(isSidebarToggleShortcut({ ...base, target: { tagName: "DIV", isContentEditable: true } })).toBe(false));
  test("ignored with Alt", () => expect(isSidebarToggleShortcut({ ...base, altKey: true })).toBe(false));
  test("ignored with Shift", () => expect(isSidebarToggleShortcut({ ...base, shiftKey: true })).toBe(false));
  test("plain b ignored", () => expect(isSidebarToggleShortcut({ ...base, ctrlKey: false })).toBe(false));
});

describe("toShortcutEvent", () => {
  // DOM KeyboardEvent exposes its fields as prototype getters, which object spread drops.
  class FakeKeyboardEvent {
    get key() {
      return "b";
    }
    get ctrlKey() {
      return true;
    }
    get metaKey() {
      return false;
    }
    get altKey() {
      return false;
    }
    get shiftKey() {
      return false;
    }
    get target() {
      return { tagName: "BODY" };
    }
  }

  test("keeps getter-backed modifier keys so Ctrl+B is recognised", () => {
    const event = toShortcutEvent(new FakeKeyboardEvent() as unknown as KeyboardEvent);
    expect(isSidebarToggleShortcut(event)).toBe(true);
  });
});

describe("narrow-window toggle", () => {
  test("toggling while narrow expands the sidebar for the session", () => {
    const next = toggleSidebar({ pref: false, narrowExpanded: false }, 900);
    expect(resolveSidebarCollapsed(next.pref, 900, next.narrowExpanded)).toBe(false);
  });
  test("toggling while narrow leaves the stored preference alone", () => {
    expect(toggleSidebar({ pref: true, narrowExpanded: false }, 900).pref).toBe(true);
  });
  test("toggling again while narrow collapses it", () => {
    const next = toggleSidebar({ pref: false, narrowExpanded: true }, 900);
    expect(resolveSidebarCollapsed(next.pref, 900, next.narrowExpanded)).toBe(true);
  });
  test("toggling while wide flips and stores the preference", () => {
    expect(toggleSidebar({ pref: false, narrowExpanded: false }, 1400)).toEqual({ pref: true, narrowExpanded: false });
  });
  test("narrow override is ignored once the window is wide", () => {
    expect(resolveSidebarCollapsed(true, 1400, true)).toBe(true);
  });
});
