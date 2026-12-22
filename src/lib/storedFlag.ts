import { browserStorage } from "./drafts";

/** Small UI choices kept on this PC. Without storage they are simply forgotten. */
export function readFlag(key: string): string | null {
  try {
    return browserStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeFlag(key: string, value: string): void {
  try {
    browserStorage()?.setItem(key, value);
  } catch {
    // forgotten next time
  }
}
