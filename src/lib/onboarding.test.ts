import { describe, expect, test } from "vitest";
import { onboardingStatus } from "./onboarding";

const steps = (hasPriority: boolean, hasLog: boolean, hasEndedDay: boolean) => ({ hasPriority, hasLog, hasEndedDay });

describe("getting started", () => {
  test("shows for someone who hasn't used the app yet", () => {
    expect(onboardingStatus(null, steps(false, false, false))).toBe("active");
    expect(onboardingStatus(null, steps(true, false, false))).toBe("active");
  });

  test("never shows for someone who already uses the app", () => {
    expect(onboardingStatus(null, steps(true, true, false))).toBe("done");
  });

  test("once shown, stays until every step is done", () => {
    expect(onboardingStatus("active", steps(true, true, false))).toBe("active");
    expect(onboardingStatus("active", steps(true, true, true))).toBe("done");
  });

  test("stays hidden after it was finished or hidden", () => {
    expect(onboardingStatus("done", steps(false, false, false))).toBe("done");
  });
});
