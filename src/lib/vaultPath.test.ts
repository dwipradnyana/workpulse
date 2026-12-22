import { expect, test } from "vitest";
import { pathInVault } from "./vaultPath";

test("leaves out the vault folder, so the file name stays readable", () => {
  expect(pathInVault("C:\\Users\\Me\\Vault\\WorkPulse\\Daily\\2026-12-22.md", "C:\\Users\\Me\\Vault")).toBe(
    "WorkPulse\\Daily\\2026-12-22.md",
  );
});

test("Windows ignores case, slash direction and a trailing slash", () => {
  expect(pathInVault("C:\\Vault\\WorkPulse/Daily/a.md", "c:/vault/")).toBe("WorkPulse/Daily/a.md");
});

test("files outside the current vault keep their full path", () => {
  expect(pathInVault("C:\\Vault2\\a.md", "C:\\Vault")).toBe("C:\\Vault2\\a.md");
  expect(pathInVault("C:\\Vault\\a.md", "")).toBe("C:\\Vault\\a.md");
});
