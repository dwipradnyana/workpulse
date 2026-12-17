export const SIDEBAR_STORAGE_KEY = "wp.sidebarCollapsed";
export const SIDEBAR_AUTO_COLLAPSE_WIDTH = 1000;

/** Stored "collapsed" preference. Anything unreadable means expanded. */
export function readSidebarPref(storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeSidebarPref(storage: Pick<Storage, "setItem"> | null, collapsed: boolean): void {
  try {
    storage?.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
  } catch {
    // storage unavailable: preference just isn't remembered
  }
}

export interface SidebarState {
  /** Stored preference, used while the window is wide. */
  pref: boolean;
  /** Session-only: user expanded the sidebar while the window is narrow. */
  narrowExpanded: boolean;
}

export function isNarrowWindow(windowWidth: number): boolean {
  return windowWidth < SIDEBAR_AUTO_COLLAPSE_WIDTH;
}

/** Narrow windows collapse the sidebar unless the user expanded it this session; wide ones follow the preference. */
export function resolveSidebarCollapsed(pref: boolean, windowWidth: number, narrowExpanded = false): boolean {
  return isNarrowWindow(windowWidth) ? !narrowExpanded : pref;
}

/** Narrow: flip the session override, keep the stored preference. Wide: flip and store the preference. */
export function toggleSidebar(state: SidebarState, windowWidth: number): SidebarState {
  if (isNarrowWindow(windowWidth)) return { pref: state.pref, narrowExpanded: !state.narrowExpanded };
  return { pref: !state.pref, narrowExpanded: false };
}

export interface ShortcutEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: { tagName?: string; isContentEditable?: boolean } | null;
}

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function isSidebarToggleShortcut(e: ShortcutEventLike): boolean {
  if (e.key.toLowerCase() !== "b") return false;
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
  const target = e.target;
  if (target?.isContentEditable) return false;
  if (target?.tagName && TYPING_TAGS.has(target.tagName.toUpperCase())) return false;
  return true;
}

/** Copies the fields we need explicitly: KeyboardEvent fields are prototype getters that spread would drop. */
export function toShortcutEvent(e: KeyboardEvent): ShortcutEventLike {
  return {
    key: e.key,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    altKey: e.altKey,
    shiftKey: e.shiftKey,
    target: e.target as ShortcutEventLike["target"],
  };
}
