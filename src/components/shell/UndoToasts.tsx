import { useEffect, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { undoToasts } from "../../lib/undoToasts";
import { Button, IconButton } from "../ui";

export function UndoToasts() {
  const toasts = useSyncExternalStore(undoToasts.subscribe, undoToasts.get);
  const empty = toasts.length === 0;

  // The last toast can disappear under the pointer, which fires no mouseleave.
  useEffect(() => {
    if (empty) undoToasts.resume();
  }, [empty]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex flex-col items-center gap-2 px-4"
    >
      {!empty && (
        <div
          className="pointer-events-auto flex max-w-full flex-col items-center gap-2"
          onMouseEnter={undoToasts.pause}
          onMouseLeave={undoToasts.resume}
          onFocus={undoToasts.pause}
          onBlur={undoToasts.resume}
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="wp-fade-in flex max-w-full items-center gap-2 rounded-card border border-border-strong bg-surface py-1.5 pr-1.5 pl-4 text-sm text-fg shadow-overlay"
            >
              <span className="min-w-0 truncate">{toast.message}</span>
              {toast.canUndo && (
                <Button size="sm" variant="ghost" tone="accent" onClick={() => void undoToasts.undo(toast.id)}>
                  Undo
                </Button>
              )}
              <IconButton icon={X} label="Dismiss" size="sm" onClick={() => undoToasts.dismiss(toast.id)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
