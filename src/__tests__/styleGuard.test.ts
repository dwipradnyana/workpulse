import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Files (or directories) already moved to the design-token system.
 * Each redesign task appends its files here.
 */
export const MIGRATED_FILES: string[] = ["src/index.css", "index.html", "src/components/ui", "src/components/shell", "src/windows/MainCockpit.tsx", "src/features/today/TodayView.tsx", "src/features/shutdown/MorningCarryOverBanner.tsx", "src/features/ai", "src/features/meetings", "src/features/history", "src/features/obsidian", "src/features/settings", "src/features/focus", "src/features/shutdown", "src/windows", "src/lib/tags.ts", "src/App.tsx"];

const RAW_PALETTE =
  /\b(?:bg|text|border|ring|from|to|via|fill|stroke|outline|divide|placeholder|shadow)-(?:indigo|slate|emerald|amber|red|blue|violet|gray|zinc)-\d/;

function expand(path: string): string[] {
  if (statSync(path).isDirectory()) {
    return readdirSync(path).flatMap((name) => expand(join(path, name)));
  }
  return /\.(tsx?|css|html)$/.test(path) && !/\.test\.ts$/.test(path) ? [path] : [];
}

function stripLegacyBlock(content: string): string {
  return content.replace(/\/\* legacy-aliases:start \*\/[\s\S]*?\/\* legacy-aliases:end \*\//, "");
}

describe("style guard: migrated files use design tokens only", () => {
  for (const file of MIGRATED_FILES.flatMap(expand)) {
    test(file, () => {
      const content = stripLegacyBlock(readFileSync(file, "utf8"));
      expect(content).not.toMatch(RAW_PALETTE);
      expect(content).not.toContain("var(--wp-");
    });
  }
});
