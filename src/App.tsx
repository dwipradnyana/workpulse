import { lazy, Suspense, useEffect, useState } from "react";
import { getSettings, subscribeDataChanged } from "./lib/tauri";
import { applyTheme } from "./lib/theme";
import type { ThemeMode } from "./lib/types";
import { MainCockpit } from "./windows/MainCockpit";
import { QuickCapture } from "./windows/QuickCapture";

const Gallery = import.meta.env.DEV ? lazy(() => import("./components/ui/Gallery")) : null;

export function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>("dark");

  useEffect(() => {
    const syncTheme = () => {
      void getSettings()
        .then((s) => {
          setThemeMode(s.theme);
          applyTheme(s.theme);
        })
        .catch(() => {
          applyTheme("dark");
        });
    };

    syncTheme();

    let unlisten: (() => void) | undefined;
    void subscribeDataChanged((scope) => {
      if (scope === "settings" || scope === "all") {
        syncTheme();
      }
    }).then((fn) => {
      unlisten = fn;
    });

    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onMediaChange = () => {
      if (themeMode === "system") {
        applyTheme("system");
      }
    };
    media?.addEventListener?.("change", onMediaChange);

    return () => {
      unlisten?.();
      media?.removeEventListener?.("change", onMediaChange);
    };
  }, [themeMode]);

  const params = new URLSearchParams(window.location.search);
  const windowMode = params.get("window");

  if (Gallery && windowMode === "ui-gallery") {
    return (
      <Suspense fallback={null}>
        <Gallery />
      </Suspense>
    );
  }

  if (windowMode === "quick-capture") {
    document.documentElement.dataset.window = "quick-capture";
    return <QuickCapture />;
  }

  return <MainCockpit />;
}

export default App;
