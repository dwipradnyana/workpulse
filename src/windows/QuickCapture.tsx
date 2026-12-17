import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Zap } from "lucide-react";
import {
  createLog,
  hideQuickCapture,
  listPriorities,
  subscribeDataChanged,
} from "../lib/tauri";
import { getTagClass, PRESET_TAGS } from "../lib/tags";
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
      setError(err instanceof Error ? err.message : "Failed to save log");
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
        className="flex h-full flex-col justify-between rounded-xl border border-[var(--wp-border-strong)] bg-[var(--wp-card)]/95 px-4 py-3 shadow-2xl backdrop-blur-md"
      >
        <div className="flex items-center gap-3 border-b border-[var(--wp-border)] pb-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-500 dark:text-indigo-400">
            <Zap className="h-4 w-4" />
          </div>
          <input
            ref={inputRef}
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Quick log what you just finished... (type #win, #task, #blocker)"
            className="flex-1 bg-transparent text-sm text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving || !text.trim()}
            className="rounded-md bg-indigo-500 px-3 py-1 text-xs font-medium text-white transition hover:bg-indigo-400 disabled:opacity-40"
          >
            {saving ? "..." : "Save Log"}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--wp-muted)]">Priority:</span>
            <select
              value={selectedPriorityId}
              onChange={(e) =>
                setSelectedPriorityId(e.target.value === "" ? "" : Number(e.target.value))
              }
              className="max-w-[200px] truncate rounded border border-[var(--wp-border-strong)] bg-[var(--wp-surface)] px-2 py-1 text-[11px] text-[var(--wp-text-secondary)] focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Unlinked</option>
              {priorities.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          {error ? (
            <span className="text-red-500 dark:text-red-400">{error}</span>
          ) : tagSuggestions.length > 0 ? (
            <div className="flex items-center gap-1">
              <span className="text-[var(--wp-muted)]">Tab:</span>
              {tagSuggestions.map((tag, idx) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => applyTagSuggestion(tag)}
                  className={`rounded-full border px-2 py-0.5 font-mono transition ${getTagClass(tag)} ${
                    idx === activeTagIdx ? "ring-1 ring-indigo-400" : "opacity-75"
                  }`}
                >
                  {tag}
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
                  className={`rounded-full border px-2 py-0.5 font-mono transition hover:opacity-100 ${getTagClass(tag)} opacity-85`}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
