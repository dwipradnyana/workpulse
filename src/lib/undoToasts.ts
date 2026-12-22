import { errorText } from "./errorText";

export const UNDO_SECONDS = 10;

/** May return a message to show afterwards, when the result isn't obvious. */
type UndoAction = () => unknown;

export interface UndoToast {
  id: number;
  message: string;
  canUndo: boolean;
}

export function createUndoToasts() {
  let toasts: readonly UndoToast[] = [];
  let nextId = 1;
  let paused = false;
  const actions = new Map<number, UndoAction>();
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const listeners = new Set<() => void>();

  const set = (next: readonly UndoToast[]) => {
    toasts = next;
    listeners.forEach((listener) => listener());
  };

  const dismiss = (id: number) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
    actions.delete(id);
    set(toasts.filter((t) => t.id !== id));
  };

  const startTimer = (id: number) => {
    if (!paused) timers.set(id, setTimeout(() => dismiss(id), UNDO_SECONDS * 1000));
  };

  const add = (message: string, action?: UndoAction) => {
    const id = nextId++;
    if (action) actions.set(id, action);
    set([...toasts, { id, message, canUndo: Boolean(action) }]);
    startTimer(id);
  };

  const resume = () => {
    if (!paused) return;
    paused = false;
    toasts.forEach((t) => startTimer(t.id));
  };

  return {
    get: () => toasts,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    show: (message: string, undo: UndoAction) => add(message, undo),
    notify: (message: string) => add(message),
    dismiss,
    undo: async (id: number) => {
      const action = actions.get(id);
      if (!action) return;
      dismiss(id);
      try {
        const message = await action();
        if (typeof message === "string") add(message);
      } catch (err) {
        add(`Couldn't undo: ${errorText(err, "something went wrong.")}`);
      }
    },
    /** While the pointer or focus is on the toasts, they stay. */
    pause: () => {
      paused = true;
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    },
    resume,
    clear: () => {
      toasts.forEach((t) => dismiss(t.id));
      resume();
    },
  };
}

export const undoToasts = createUndoToasts();
