/** Editor contents that live outside the page, so they survive page switches and app restarts. */

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

interface Contents<T> {
  value: T;
  /** What `value` looked like when it was last loaded, saved or cleared. */
  saved: T;
}

export interface DraftState<T> extends Contents<T> {
  /** Has content that isn't saved as a record yet. */
  unsaved: boolean;
  /** The unsaved content is stored and will be there after a restart. */
  stored: boolean;
}

export interface Draft<T extends object> {
  get: () => DraftState<T>;
  subscribe: (listener: () => void) => () => void;
  /** Applies an edit. */
  patch: (change: Partial<T> | ((value: T) => Partial<T>)) => void;
  /** Replaces everything with a saved record, or with blank fields. */
  load: (value?: T) => void;
  snapshot: () => Contents<T>;
  restore: (contents: Contents<T>) => void;
}

function sameType(a: unknown, b: unknown): boolean {
  // Nullable fields default to null, so any stored value is acceptable there.
  if (b === null) return true;
  return typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && a !== null;
}

function withDefaults<T extends object>(raw: unknown, blank: T): T {
  const result = { ...blank };
  if (raw === null || typeof raw !== "object") return result;
  for (const key of Object.keys(blank) as (keyof T)[]) {
    const stored = (raw as Partial<T>)[key];
    if (stored !== undefined && sameType(stored, blank[key])) result[key] = stored as T[keyof T];
  }
  return result;
}

export function createDraft<T extends object>({
  key,
  blank,
  hasContent,
  storage,
}: {
  key: string;
  blank: T;
  /** Whether there is anything worth keeping; settings alone are not. */
  hasContent: (value: T) => boolean;
  storage: DraftStorage | null;
}): Draft<T> {
  const listeners = new Set<() => void>();

  const isUnsaved = ({ value, saved }: Contents<T>) =>
    hasContent(value) && JSON.stringify(value) !== JSON.stringify(saved);

  const read = (): Contents<T> => {
    try {
      const parsed = JSON.parse(storage?.getItem(key) ?? "null") as Partial<Contents<unknown>> | null;
      return { value: withDefaults(parsed?.value, blank), saved: withDefaults(parsed?.saved, blank) };
    } catch {
      return { value: blank, saved: blank };
    }
  };

  const store = (contents: Contents<T>, unsaved: boolean): boolean => {
    try {
      if (!storage) return false;
      if (unsaved) storage.setItem(key, JSON.stringify(contents));
      else storage.removeItem(key);
      return unsaved;
    } catch {
      return false;
    }
  };

  const initial = read();
  const initialUnsaved = isUnsaved(initial);
  let state: DraftState<T> = { ...initial, unsaved: initialUnsaved, stored: initialUnsaved };

  const set = ({ value, saved }: Contents<T>) => {
    const unsaved = isUnsaved({ value, saved });
    state = { value, saved, unsaved, stored: store({ value, saved }, unsaved) };
    listeners.forEach((listener) => listener());
  };

  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    patch: (change) => {
      const next = typeof change === "function" ? change(state.value) : change;
      set({ value: { ...state.value, ...next }, saved: state.saved });
    },
    load: (value = blank) => set({ value, saved: value }),
    snapshot: () => ({ value: state.value, saved: state.saved }),
    restore: set,
  };
}

export function browserStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
