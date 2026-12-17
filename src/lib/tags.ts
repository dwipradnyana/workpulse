export const PRESET_TAGS = ["#win", "#task", "#blocker", "#meeting", "#note"] as const;

export type TagTone = "success" | "danger" | "accent" | "neutral";

const TAG_TONES: Record<string, TagTone> = {
  "#win": "success",
  "#blocker": "danger",
  "#task": "accent",
};

export function getTagTone(tag: string): TagTone {
  return TAG_TONES[tag.toLowerCase()] ?? "neutral";
}

/** Formats an SQLite UTC datetime ("YYYY-MM-DD HH:MM:SS") or ISO timestamp to local HH:mm. */
export function formatLogTime(raw: string): string {
  const normalized = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return raw.slice(11, 16) || raw;
  }
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatWorkdayLabel(workdayDate: string): string {
  const date = new Date(`${workdayDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return workdayDate;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function extractTagsFromContent(content: string): string[] {
  const found: string[] = [];
  for (const token of content.split(/\s+/)) {
    if (token.startsWith("#")) {
      const cleaned = token.slice(1).match(/^[a-zA-Z0-9_-]+/)?.[0];
      if (cleaned) {
        const tag = `#${cleaned.toLowerCase()}`;
        if (!found.includes(tag)) found.push(tag);
      }
    }
  }
  return found;
}
