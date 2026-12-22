/**
 * Backend errors about its own workings ("Failed querying…", "Database lock poisoned"),
 * which tell the user nothing. Messages worth showing are worded "Failed to…" or as a sentence.
 */
const INTERNAL = /^Failed \w+ing\b|\block (?:poisoned|failed)|Query returned no rows/;

/** Tauri commands reject with a plain string, everything else throws an Error. */
export function errorText(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (INTERNAL.test(message)) {
    console.error(message);
    return fallback;
  }
  return message.trim() ? message : fallback;
}
