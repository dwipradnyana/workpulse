import { useRef } from "react";
import { getSettings, updateSettings } from "./tauri";
import type { AppSettings, SettingsPatch } from "./types";

/**
 * Saves a change right away: it shows immediately, and goes back to what is stored if saving fails.
 * `settled` resolves once earlier saves are finished, for actions that depend on them.
 */
export function useSaveSettings(settings: AppSettings | null, onUpdated: (settings: AppSettings) => void) {
  const latest = useRef(0);
  const pending = useRef<Promise<unknown>>(Promise.resolve());

  const save = async (patch: SettingsPatch): Promise<void> => {
    const request = ++latest.current;
    if (settings) onUpdated({ ...settings, ...patch });

    const saving = updateSettings(patch);
    pending.current = saving.catch(() => {});
    try {
      const updated = await saving;
      // An older answer would undo a newer change on screen.
      if (request === latest.current) onUpdated(updated);
    } catch (err) {
      onUpdated(await getSettings());
      throw err;
    }
  };

  return { save, settled: () => pending.current };
}
