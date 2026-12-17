import type { ThemeMode } from "./types";

export const THEME_CACHE_KEY = "wp.themeEffective";

export function resolveEffectiveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "light" || mode === "dark") return mode;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "dark";
}

/** Last effective theme, used for first paint before settings load. */
export function readCachedTheme(storage: Pick<Storage, "getItem"> | null): "light" | "dark" {
  try {
    const cached = storage?.getItem(THEME_CACHE_KEY);
    return cached === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function applyTheme(mode: ThemeMode): "light" | "dark" {
  const effective = resolveEffectiveTheme(mode);
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", effective);
  }
  try {
    window.localStorage.setItem(THEME_CACHE_KEY, effective);
  } catch {
    // storage unavailable: next start may briefly show the default theme
  }
  return effective;
}
