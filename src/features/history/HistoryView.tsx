import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { searchLogs, subscribeDataChanged } from "../../lib/tauri";
import { formatLogTime, getTagClass, PRESET_TAGS } from "../../lib/tags";
import type { WorkLog } from "../../lib/types";

export function HistoryView() {
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [results, setResults] = useState<WorkLog[]>([]);
  const [loading, setLoading] = useState(false);

  const runSearch = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await searchLogs({
        query: query || undefined,
        tagFilter: tagFilter === "all" ? undefined : tagFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
      setResults(rows);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, query, tagFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runSearch();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [runSearch]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void subscribeDataChanged((scope) => {
      if (scope === "logs" || scope === "all") {
        void runSearch();
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [runSearch]);

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--wp-text)]">
              History &amp; FTS5 Full-Text Search
            </h2>
            <p className="mt-0.5 text-xs text-[var(--wp-muted)]">
              Search work logs across days by keyword, tag, or date range.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[var(--wp-muted)]">
            {loading ? "Searching..." : `${results.length} results`}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--wp-subtle)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search keywords... (e.g. auth, redis, staging)"
              className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] py-2 pl-9 pr-3 text-xs text-[var(--wp-text)] placeholder-[var(--wp-subtle)] focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="From date"
              className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2.5 py-1.5 text-xs text-[var(--wp-text-secondary)] focus:border-indigo-500 focus:outline-none"
            />
            <span className="text-[var(--wp-subtle)]">–</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2.5 py-1.5 text-xs text-[var(--wp-text-secondary)] focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {(["all", ...PRESET_TAGS] as const).map((tag) => {
            const active = tagFilter === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(tag)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                  active
                    ? "border-indigo-500/50 bg-indigo-500/15 font-medium text-indigo-600 dark:text-indigo-300"
                    : "border-[var(--wp-border)] bg-[var(--wp-surface)] text-[var(--wp-muted)] hover:text-[var(--wp-text)]"
                }`}
              >
                {tag === "all" ? "All Tags" : tag}
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-card)] p-4">
        {results.length === 0 ? (
          <p className="py-10 text-center text-xs text-[var(--wp-subtle)]">
            No logs match the current filter.
          </p>
        ) : (
          <div className="divide-y divide-[var(--wp-border)]">
            {results.map((log) => (
              <div key={log.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <div className="w-24 shrink-0 font-mono text-[11px] text-[var(--wp-muted)]">
                  <div>{log.workdayDate}</div>
                  <div className="text-[var(--wp-subtle)]">{formatLogTime(log.createdAt)}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-relaxed text-[var(--wp-text)]">{log.content}</p>
                  {(log.tags.length > 0 || log.priorityTitle) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {log.tags.map((tag) => (
                        <span
                          key={tag}
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${getTagClass(tag)}`}
                        >
                          {tag}
                        </span>
                      ))}
                      {log.priorityTitle && (
                        <span className="rounded border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2 py-0.5 text-[10px] text-[var(--wp-muted)]">
                          ↳ {log.priorityTitle}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
