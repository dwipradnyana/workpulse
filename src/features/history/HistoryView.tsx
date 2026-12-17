import { useCallback, useEffect, useState } from "react";
import { SearchX, Search } from "lucide-react";
import { Badge, Card, EmptyState, FilterChip, Input } from "../../components/ui";
import { searchLogs, subscribeDataChanged } from "../../lib/tauri";
import { formatLogTime, formatWorkdayLabel, getTagTone, PRESET_TAGS } from "../../lib/tags";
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

  // Results arrive newest-first; group consecutive rows by workday for display.
  const groups: { date: string; logs: WorkLog[] }[] = [];
  for (const log of results) {
    const last = groups[groups.length - 1];
    if (last && last.date === log.workdayDate) last.logs.push(log);
    else groups.push({ date: log.workdayDate, logs: [log] });
  }

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search keywords... (e.g. auth, redis, staging)"
            aria-label="Search work logs"
            className="h-12 w-full rounded-full border border-border bg-surface pr-4 pl-11 text-[15px] text-fg shadow-sm outline-none transition-colors placeholder:text-fg-subtle hover:border-border-strong focus:border-accent focus:ring-2 focus:ring-ring"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by tag">
            {(["all", ...PRESET_TAGS] as const).map((tag) => (
              <FilterChip key={tag} active={tagFilter === tag} onClick={() => setTagFilter(tag)}>
                {tag === "all" ? "All Tags" : tag}
              </FilterChip>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-36">
              <Input type="date" size="sm" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" />
            </div>
            <span className="text-fg-subtle">–</span>
            <div className="w-36">
              <Input type="date" size="sm" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" />
            </div>
          </div>
        </div>

        <p className="text-[13px] text-fg-muted" aria-live="polite">
          {loading ? "Searching..." : `${results.length} results`}
        </p>
      </div>

      {results.length === 0 ? (
        <Card padding="none">
          <EmptyState icon={SearchX} title="No logs match the current filter." description="Try another keyword, tag or date range." />
        </Card>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.date}>
              <h2 className="mb-2 text-[13px] font-medium text-fg-muted">{formatWorkdayLabel(group.date)}</h2>
              <Card padding="none">
                <ul className="divide-y divide-border">
                  {group.logs.map((log) => (
                    <li key={log.id} className="flex items-start gap-3 px-5 py-3">
                      <span className="mt-px w-11 shrink-0 font-mono text-xs leading-5 text-fg-subtle">
                        {formatLogTime(log.createdAt)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-fg">{log.content}</p>
                        {(log.tags.length > 0 || log.priorityTitle) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {log.tags.map((tag) => (
                              <Badge key={tag} tone={getTagTone(tag)}>
                                {tag}
                              </Badge>
                            ))}
                            {log.priorityTitle && <span className="text-xs text-fg-muted">↳ {log.priorityTitle}</span>}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
