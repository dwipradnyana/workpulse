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
      <section className="rounded-xl border border-[#252A34] bg-[#171A21] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">History &amp; FTS5 Full-Text Search</h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              Cari catatan kerja lintas hari berdasarkan kata kunci, tag, atau rentang tanggal.
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#9CA3AF]">
            {loading ? "Mencari..." : `${results.length} hasil`}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kata kunci... (contoh: auth, redis, staging)"
              className="w-full rounded-lg border border-[#252A34] bg-[#0F1115] py-2 pl-9 pr-3 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Dari tanggal"
              className="rounded-lg border border-[#252A34] bg-[#0F1115] px-2.5 py-1.5 text-xs text-[#D1D5DB] focus:border-blue-500 focus:outline-none"
            />
            <span className="text-[#6B7280]">–</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Sampai tanggal"
              className="rounded-lg border border-[#252A34] bg-[#0F1115] px-2.5 py-1.5 text-xs text-[#D1D5DB] focus:border-blue-500 focus:outline-none"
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
                    ? "border-blue-500/50 bg-blue-500/20 font-medium text-blue-300"
                    : "border-[#252A34] bg-[#0F1115] text-[#9CA3AF] hover:text-[#F3F4F6]"
                }`}
              >
                {tag === "all" ? "All Tags" : tag}
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-[#252A34] bg-[#171A21] p-4">
        {results.length === 0 ? (
          <p className="py-10 text-center text-xs text-[#6B7280]">
            Tidak ada log yang cocok dengan filter saat ini.
          </p>
        ) : (
          <div className="divide-y divide-[#252A34]">
            {results.map((log) => (
              <div key={log.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <div className="w-24 shrink-0 font-mono text-[11px] text-[#9CA3AF]">
                  <div>{log.workdayDate}</div>
                  <div className="text-[#6B7280]">{formatLogTime(log.createdAt)}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-relaxed text-[#E5E7EB]">{log.content}</p>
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
                        <span className="rounded border border-[#252A34] bg-[#0F1115] px-2 py-0.5 text-[10px] text-[#9CA3AF]">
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
