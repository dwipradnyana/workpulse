/** Tauri commands reject with a plain string, everything else throws an Error. */
export function errorText(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  return typeof err === "string" && err.trim() ? err : fallback;
}
