import { expect, test } from "vitest";
import { buttonClasses } from "./buttonStyles";

const tokens = (cls: string) => cls.split(/\s+/);

test("danger tone on ghost button hovers red, not neutral", () => {
  const cls = tokens(buttonClasses("ghost", "danger"));
  expect(cls).toContain("hover:text-danger");
  expect(cls).not.toContain("hover:text-fg");
});

test("accent tone on ghost button is accent-coloured, not muted", () => {
  const cls = tokens(buttonClasses("ghost", "accent"));
  expect(cls).toContain("text-accent-text");
  expect(cls).not.toContain("text-fg-muted");
});

test("default ghost button keeps muted text with neutral hover", () => {
  const cls = tokens(buttonClasses("ghost"));
  expect(cls).toContain("text-fg-muted");
  expect(cls).toContain("hover:text-fg");
});

test("primary button is filled with the accent and has no competing colours", () => {
  const cls = tokens(buttonClasses("primary"));
  expect(cls.filter((c) => c.startsWith("bg-"))).toEqual(["bg-accent"]);
  expect(cls.filter((c) => c.startsWith("text-"))).toEqual(["text-accent-fg"]);
});
