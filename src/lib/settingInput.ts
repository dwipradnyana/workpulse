import type { AiProviderKind, SettingsPatch } from "./types";

/** Turns typed text into the value to save, or null when it can't be used. */
export type ParseSetting = (text: string) => string | null;

export const required: ParseSetting = (text) => text.trim() || null;

export const time: ParseSetting = (text) => (/^\d{2}:\d{2}$/.test(text) ? text : null);

export function minutesBetween(min: number, max: number): ParseSetting {
  return (text) => {
    const minutes = Math.round(Number(text));
    if (!text.trim() || Number.isNaN(minutes)) return null;
    return String(Math.min(max, Math.max(min, minutes)));
  };
}

/** What a field shows once the user leaves it, and whether that needs saving. */
export function resolveInput(draft: string, saved: string, parse: ParseSetting): { value: string; save: boolean } {
  const value = parse(draft) ?? saved;
  return { value, save: value !== saved };
}

/**
 * Settings save themselves, so picking a cloud provider must not carry over the consent
 * given to another one: they treat submitted text differently.
 */
export function chooseProvider(aiProvider: AiProviderKind): SettingsPatch {
  return aiProvider === "groq" || aiProvider === "gemini"
    ? { aiProvider, aiPrivacyAcknowledged: false }
    : { aiProvider };
}
