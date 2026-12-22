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

/** The same rule the backend uses when it saves a log (normalize_tags). */
const TAG = /(?<!\S)#[\p{L}\p{N}_-]+/gu;

export function extractTagsFromContent(content: string): string[] {
  return [...new Set((content.match(TAG) ?? []).map((tag) => tag.toLowerCase()))];
}

/** Splits a log into text and the tags typed in it. `missing` are its tags that the text doesn't contain. */
export function splitLogTags(
  content: string,
  tags: string[],
): { parts: { text: string; tag?: true }[]; missing: string[] } {
  const parts: { text: string; tag?: true }[] = [];
  let end = 0;
  for (const match of content.matchAll(TAG)) {
    if (match.index > end) parts.push({ text: content.slice(end, match.index) });
    parts.push({ text: match[0], tag: true });
    end = match.index + match[0].length;
  }
  if (end < content.length) parts.push({ text: content.slice(end) });

  const typed = extractTagsFromContent(content);
  return { parts, missing: tags.filter((tag) => !typed.includes(tag.toLowerCase())) };
}
