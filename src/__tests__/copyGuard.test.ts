import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

/** Internal jargon and retired names that must not reach the screen. */
const BANNED =
  /SQLite|FTS5|SHA-256|JSON Schema|BYOK|Anti-Hallucination|Offline (?:Mode|Template)|Shutdown Ritual|Workday Ritual|Workday Cockpit|Quick[- ]Capture\b|Setup AI|OS Credential|[Tt]oast notification|"Failed to |err instanceof Error/;

const RUST_FILES = ["tray.rs", "lib.rs", "focus/mod.rs", "commands/focus.rs", "commands/system.rs"];

function expand(path: string): string[] {
  if (statSync(path).isDirectory()) return readdirSync(path).flatMap((name) => expand(join(path, name)));
  return path.endsWith(".tsx") && !path.endsWith("Gallery.tsx") ? [path] : [];
}

describe("copy guard: plain words on screen", () => {
  const files = [...expand("src"), "src/lib/aiStatus.ts", ...RUST_FILES.map((f) => `src-tauri/src/${f}`)];
  for (const file of files) {
    test(file, () => {
      const offending = readFileSync(file, "utf8")
        .split(/\r?\n/)
        .filter((line) => !/^\s*(?:\/\/|\*|\/\*|\{\/\*)/.test(line) && !/map_err/.test(line) && BANNED.test(line));
      expect(offending).toEqual([]);
    });
  }
});
