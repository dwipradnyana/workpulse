import { useCallback, useEffect, useRef, useState } from "react";
import {
  isNarrowWindow,
  isSidebarToggleShortcut,
  readSidebarPref,
  resolveSidebarCollapsed,
  toggleSidebar,
  toShortcutEvent,
  writeSidebarPref,
  type SidebarState,
} from "../../lib/sidebarPref";

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function useSidebar(): { collapsed: boolean; pref: boolean; toggle: () => void } {
  const [state, setState] = useState<SidebarState>(() => ({ pref: readSidebarPref(safeStorage()), narrowExpanded: false }));
  const [width, setWidth] = useState(() => window.innerWidth);
  const collapsed = resolveSidebarCollapsed(state.pref, width, state.narrowExpanded);

  const toggle = useCallback(() => {
    setState((prev) => {
      const next = toggleSidebar(prev, window.innerWidth);
      if (next.pref !== prev.pref) writeSidebarPref(safeStorage(), next.pref);
      return next;
    });
  }, []);

  // Crossing the breakpoint drops the session-only narrow override.
  const wasNarrow = useRef(isNarrowWindow(width));
  useEffect(() => {
    const onResize = () => {
      const w = window.innerWidth;
      const narrow = isNarrowWindow(w);
      if (narrow !== wasNarrow.current) {
        wasNarrow.current = narrow;
        setState((prev) => (prev.narrowExpanded ? { ...prev, narrowExpanded: false } : prev));
      }
      setWidth(w);
    };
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

  return { collapsed, pref: state.pref, toggle };
}
