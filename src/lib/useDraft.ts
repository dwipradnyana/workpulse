import { useSyncExternalStore } from "react";
import type { Draft, DraftState } from "./drafts";
import { undoToasts } from "./undoToasts";

export function useDraft<T extends object>(draft: Draft<T>): DraftState<T> {
  return useSyncExternalStore(draft.subscribe, draft.get);
}

/** Runs a change that replaces text in the editor; if that text wasn't saved, offers to bring it back. */
export function replaceWithUndo<T extends object>(
  draft: Draft<T>,
  message: string,
  change: () => void,
  losesWork = draft.get().unsaved,
): void {
  const before = draft.snapshot();
  change();
  if (losesWork) undoToasts.show(message, () => draft.restore(before));
}
