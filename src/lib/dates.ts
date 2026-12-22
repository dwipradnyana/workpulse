/** YYYY-MM-DD for the local calendar day (toISOString() would give the UTC day). */
export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function format(isoDate: string, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(`${isoDate}T12:00:00`);
  return Number.isNaN(date.getTime()) ? isoDate : new Intl.DateTimeFormat("en-US", options).format(date);
}

/** For headings: "Tuesday, Dec 22, 2026". */
export function formatWorkdayLabel(isoDate: string): string {
  return format(isoDate, { weekday: "long", day: "numeric", month: "short", year: "numeric" });
}

/** For lists and running text: "Dec 22, 2026". */
export function formatDate(isoDate: string): string {
  return format(isoDate, { day: "numeric", month: "short", year: "numeric" });
}

/** "Nov 30 – Dec 6, 2026", or a single date when both are the same. */
export function formatDateRange(from: string, to: string): string {
  if (from === to) return formatDate(to);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${sameYear ? format(from, { day: "numeric", month: "short" }) : formatDate(from)} – ${formatDate(to)}`;
}

/** Reads an SQLite UTC datetime ("YYYY-MM-DD HH:MM:SS") or an ISO timestamp. */
function parseTimestamp(raw: string): Date {
  return new Date(raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`);
}

/** Local time of a stored timestamp: "17:26". */
export function formatLogTime(raw: string): string {
  const date = parseTimestamp(raw);
  if (Number.isNaN(date.getTime())) return raw.slice(11, 16) || raw;
  return new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

/** Local date and time of a stored timestamp: "Dec 22, 2026, 17:26". */
export function formatDateTime(raw: string): string {
  const date = parseTimestamp(raw);
  return Number.isNaN(date.getTime()) ? raw : `${formatDate(toLocalIsoDate(date))}, ${formatLogTime(raw)}`;
}
