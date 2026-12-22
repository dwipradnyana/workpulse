const STORAGE_KEY = "wp.dismissedNote";

/** The workday whose note the user has already read, or null. */
export function readDismissedNote(storage: Pick<Storage, "getItem"> | null): string | null {
  try {
    return storage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function writeDismissedNote(storage: Pick<Storage, "setItem"> | null, date: string): void {
  try {
    storage?.setItem(STORAGE_KEY, date);
  } catch {
    // storage unavailable: the note just comes back next time
  }
}
