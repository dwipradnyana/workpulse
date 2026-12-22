import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

/** Text must reach WCAG AA (4.5:1) on every background it is actually drawn on. */
const AA = 4.5;

type Rgb = [number, number, number];
const css = readFileSync("src/index.css", "utf8");

function readTokens(theme: "light" | "dark"): Record<string, string> {
  const block = css.match(new RegExp(`\\[data-theme="${theme}"\\] \\{([^}]*)\\}`))?.[1] ?? "";
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function over(color: string, backdrop?: Rgb): Rgb {
  if (color.startsWith("#")) return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as Rgb;
  const [r, g, b, a] = color.match(/[\d.]+/g)!.map(Number);
  if (!backdrop) throw new Error(`${color} needs a backdrop`);
  return [r, g, b].map((c, i) => c * a + backdrop[i] * (1 - a)) as Rgb;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const PAGE = ["bg", "sidebar", "surface", "hover"];
/** "soft/surface" means the translucent colour painted over a surface. */
const PAIRS: [text: string, backgrounds: string[]][] = [
  ["fg", PAGE],
  ["fg-secondary", [...PAGE, "accent-soft/surface", "warning-soft/bg", "danger-soft/bg", "success-soft/bg"]],
  ["fg-muted", [...PAGE, "surface-2"]],
  ["fg-subtle", PAGE],
  ["accent-fg", ["accent", "accent-hover"]],
  ["accent-text", ["bg", "surface", "hover", "accent-soft/surface", "accent-soft/bg"]],
  ["success", ["bg", "surface", "hover", "surface-2", "success-soft/surface"]],
  ["warning", ["surface", "hover", "surface-2", "warning-soft/surface"]],
  ["danger", ["surface", "hover", "danger-soft/surface"]],
];

describe.each(["light", "dark"] as const)("%s theme text contrast", (theme) => {
  const tokens = readTokens(theme);
  const background = (name: string): Rgb => {
    const [top, base] = name.split("/");
    return over(tokens[top], base ? over(tokens[base]) : undefined);
  };

  test.each(PAIRS.flatMap(([text, backgrounds]) => backgrounds.map((b) => [text, b])))("%s on %s", (text, name) => {
    expect(ratio(over(tokens[text]), background(name))).toBeGreaterThanOrEqual(AA);
  });

  test.each(["bg", "sidebar", "surface", "hover"])("accent icons on %s reach 3:1", (name) => {
    expect(ratio(over(tokens.accent), background(name))).toBeGreaterThanOrEqual(3);
  });
});

test("the logo keeps the app icon's colours in both themes", () => {
  const icon = readFileSync("assets/icon.svg", "utf8").toLowerCase();
  for (const theme of ["light", "dark"] as const) {
    const tokens = readTokens(theme);
    expect(icon).toContain(tokens.brand);
    expect(icon).toContain(tokens["brand-fg"]);
  }
});
