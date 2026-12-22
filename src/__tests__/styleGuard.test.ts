import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

/** Every source file must use design tokens only (raw palette classes and legacy --wp-* vars are banned). */
export const MIGRATED_FILES: string[] = ["src", "index.html"];

const RAW_PALETTE =
  /\b(?:bg|text|border|ring|from|to|via|fill|stroke|outline|divide|placeholder|shadow)-(?:indigo|slate|emerald|amber|red|blue|violet|gray|zinc)-\d/;

function expand(path: string): string[] {
  if (statSync(path).isDirectory()) {
    return readdirSync(path).flatMap((name) => expand(join(path, name)));
  }
  return /\.(tsx?|css|html)$/.test(path) && !/\.test\.ts$/.test(path) ? [path] : [];
}

describe("style guard: migrated files use design tokens only", () => {
  for (const file of MIGRATED_FILES.flatMap(expand)) {
    test(file, () => {
      const content = readFileSync(file, "utf8");
      expect(content).not.toMatch(RAW_PALETTE);
      expect(content).not.toContain("--wp-");
    });
  }
});

/** `cn` doesn't merge classes, so a second colour on a button loses or wins by CSS order. Use variant/tone. */
describe("style guard: buttons take their colours from variant and tone", () => {
  for (const file of expand("src").filter((path) => path.endsWith(".tsx"))) {
    test(file, () => {
      const buttons = readFileSync(file, "utf8").match(/<(?:Icon)?Button\b(?:=>|[^>])*>/g) ?? [];
      for (const button of buttons) {
        expect(button).not.toMatch(/className=(?:"|\{")[^"]*(?<![\w\]:-])(?:bg|text)-(?:accent|surface|fg|hover|danger|success|warning)/);
      }
    });
  }
});

describe("style guard: actions don't wait for the mouse to appear", () => {
  for (const file of expand("src").filter((path) => path.endsWith(".tsx"))) {
    test(file, () => {
      expect(readFileSync(file, "utf8")).not.toMatch(/group-hover:opacity-100/);
    });
  }
});
