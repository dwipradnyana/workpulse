import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorText } from "../lib/errorText";
import { Zap } from "lucide-react";
import {
  createLog,
  hideQuickCapture,
  listPriorities,
  subscribeDataChanged,
} from "../lib/tauri";
import { Badge, Kbd } from "../components/ui";
import { cn } from "../lib/cn";
import { getTagTone, PRESET_TAGS } from "../lib/tags";
import type { Priority } from "../lib/types";

export function QuickCapture() {
  const [text, setText] = useState("");
  const [priorities, setPriorities] = useState<Priority[]>([]);
  const [selectedPriorityId, setSelectedPriorityId] = useState<number | "">("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTagIdx, setActiveTagIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadPriorities = useCallback(async () => {
    try {
      const payload = await listPriorities();
      setPriorities(payload.today.filter((p) => p.status === "todo"));
    } catch {
      // Ignore in overlay; user can still log without linking a priority.
    }
  }, []);

  useEffect(() => {
    void loadPriorities();
    let unlisten: (() => void) | undefined;
    void subscribeDataChanged((scope) => {
      if (scope === "priorities" || scope === "all") {
        void loadPriorities();
      }
    }).then((fn) => {
      unlisten = fn;
    });

    const focusInput = () => {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    };
    focusInput();
    window.addEventListener("focus", focusInput);

    return () => {
      unlisten?.();
      window.removeEventListener("focus", focusInput);
    };
  }, [loadPriorities]);

  const activeHashPrefix = useMemo(() => {
    const match = text.match(/(?:^|\s)(#[a-zA-Z0-9_-]*)$/);
    return match ? match[1].toLowerCase() : null;
  }, [text]);

  const tagSuggestions = useMemo(() => {
    if (activeHashPrefix === null) return [];
    return PRESET_TAGS.filter((t) => t.startsWith(activeHashPrefix));
  }, [activeHashPrefix]);

  useEffect(() => {
    setActiveTagIdx(0);
  }, [activeHashPrefix]);

  const applyTagSuggestion = (tag: string) => {
    setText((prev) =>
      prev.replace(/(?:^|\s)#[a-zA-Z0-9_-]*$/, (m) =>
        m.startsWith(" ") ? ` ${tag} ` : `${tag} `
      )
    );
    inputRef.current?.focus();
  };

  const togglePresetChip = (tag: string) => {
    setText((prev) => {
      if (prev.toLowerCase().includes(tag)) return prev;
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed} ${tag} ` : `${tag} `;
    });
    inputRef.current?.focus();
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!text.trim() || saving) return;

    setSaving(true);
    setError(null);
    try {
      await createLog({
        content: text,
        priorityId: selectedPriorityId === "" ? null : Number(selectedPriorityId),
      });
      setText("");
      setSelectedPriorityId("");
      await hideQuickCapture();
    } catch (err) {
      setError(errorText(err, "Couldn't save log. Try again."));
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (tagSuggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveTagIdx((i) => (i + 1) % tagSuggestions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveTagIdx((i) => (i - 1 + tagSuggestions.length) % tagSuggestions.length);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        applyTagSuggestion(tagSuggestions[activeTagIdx]);
        return;
      }
    }

    if (e.key === "Escape") {
      e.preventDefault();
      void hideQuickCapture();
    }
  };

  return (
    <div className="h-screen w-screen bg-transparent p-1.5">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex h-full flex-col justify-between rounded-modal border border-border bg-surface px-4 py-3 shadow-overlay"
      >
        <div className="flex items-center gap-3 border-b border-border pb-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
            <Zap className="h-4 w-4" />
          </div>
          <input
            ref={inputRef}
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="What did you just finish? Add #win, #task or #blocker"
            aria-label="New log entry"
            className="min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-fg-subtle"
          />
          <button
            type="submit"
            disabled={saving || !text.trim()}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-control bg-accent px-2.5 text-[13px] font-medium text-accent-fg transition-colors hover:bg-accent-hover disabled:opacity-40"
          >
            {saving ? "Saving..." : "Save log"}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 text-xs">
          <label className="flex shrink-0 items-center gap-1.5 text-fg-muted">
            Priority
            <select
              value={selectedPriorityId}
              onChange={(e) => setSelectedPriorityId(e.target.value === "" ? "" : Number(e.target.value))}
              className="h-6 w-[150px] truncate rounded-[6px] border border-border bg-surface px-1.5 text-xs text-fg-secondary outline-none focus:border-accent"
            >
              <option value="">None</option>
              {priorities.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>

          {error ? (
            <span className="truncate text-danger">{error}</span>
          ) : tagSuggestions.length > 0 ? (
            <div className="flex items-center gap-1">
              <Kbd className="h-4 text-[10px]">Tab</Kbd>
              {tagSuggestions.map((tag, idx) => (
                <button key={tag} type="button" onClick={() => applyTagSuggestion(tag)} className="rounded-full">
                  <Badge
                    tone={getTagTone(tag)}
                    className={cn(idx === activeTagIdx ? "ring-1 ring-accent" : "opacity-70")}
                  >
                    {tag}
                  </Badge>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1">
              {PRESET_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => togglePresetChip(tag)}
                  className="rounded-full opacity-80 transition-opacity hover:opacity-100"
                >
                  <Badge tone={getTagTone(tag)}>{tag}</Badge>
                </button>
              ))}
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
