import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { cn } from "../../lib/cn";
import { isTauriRuntime } from "../../lib/tauri";

const controlBase =
  "inline-flex h-full w-[46px] items-center justify-center text-fg-muted transition-colors duration-100 outline-none focus-visible:bg-hover focus-visible:text-fg";

/**
 * Custom window title bar for the frameless main window: drag to move,
 * double-click to maximize, and theme-coloured minimize / maximize / close.
 * Renders nothing in the browser preview, where there is no native window.
 */
export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    const sync = () => void win.isMaximized().then(setMaximized).catch(() => {});
    sync();
    void win.onResized(sync).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  if (!isTauriRuntime()) return null;

  const win = getCurrentWindow();

  return (
    <div
      data-tauri-drag-region
      className="flex h-10 shrink-0 items-stretch justify-between border-b border-border bg-sidebar select-none"
    >
      <span data-tauri-drag-region className="flex items-center pl-4 text-[13px] font-medium text-fg-muted">
        WorkPulse
      </span>

      <div className="flex items-stretch">
        <button type="button" aria-label="Minimize" onClick={() => void win.minimize()} className={cn(controlBase, "hover:bg-hover hover:text-fg")}>
          <Minus className="h-4 w-4" strokeWidth={1.5} />
        </button>
        <button
          type="button"
          aria-label={maximized ? "Restore" : "Maximize"}
          onClick={() => void win.toggleMaximize()}
          className={cn(controlBase, "hover:bg-hover hover:text-fg")}
        >
          {maximized ? (
            <Copy className="h-3.5 w-3.5 -scale-x-100" strokeWidth={1.5} />
          ) : (
            <Square className="h-3.5 w-3.5" strokeWidth={1.5} />
          )}
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={() => void win.close()}
          className={cn(controlBase, "hover:bg-close hover:text-white focus-visible:bg-close focus-visible:text-white")}
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
