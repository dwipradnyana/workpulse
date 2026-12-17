import { useCallback, useEffect, useState } from "react";
import {
  isSidebarToggleShortcut,
  readSidebarPref,
  resolveSidebarCollapsed,
  toShortcutEvent,
  writeSidebarPref,
} from "../../lib/sidebarPref";

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function useSidebar(): { collapsed: boolean; pref: boolean; toggle: () => void } {
  const [pref, setPref] = useState(() => readSidebarPref(safeStorage()));
  const [width, setWidth] = useState(() => window.innerWidth);
  const collapsed = resolveSidebarCollapsed(pref, width);

  const toggle = useCallback(() => {
    // Flip what the user sees, and remember that as the new preference.
    const next = !resolveSidebarCollapsed(pref, window.innerWidth);
    setPref(next);
    writeSidebarPref(safeStorage(), next);
  }, [pref]);

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isSidebarToggleShortcut(toShortcutEvent(e))) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  return { collapsed, pref, toggle };
}
