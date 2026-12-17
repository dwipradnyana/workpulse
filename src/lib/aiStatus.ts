import type { AppSettings } from "./types";

export function isAiProviderReady(settings: AppSettings | null): boolean {
  if (!settings) return false;
  switch (settings.aiProvider) {
    case "groq":
      return settings.aiPrivacyAcknowledged && settings.hasGroqKey;
    case "gemini":
      return settings.aiPrivacyAcknowledged && settings.hasGeminiKey;
    case "ollama":
      return Boolean(settings.ollamaUrl.trim() && settings.ollamaModel.trim());
    default:
      return false;
  }
}

export function getAiProviderLabel(settings: AppSettings | null): string {
  if (!settings || settings.aiProvider === "none") return "Offline Mode";
  switch (settings.aiProvider) {
    case "groq":
      return `Groq (${settings.groqModel})`;
    case "gemini":
      return `Gemini (${settings.geminiModel})`;
    case "ollama":
      return `Ollama (${settings.ollamaModel})`;
    default:
      return "Offline Mode";
  }
}
