import type { OnboardingSteps } from "./types";

export const ONBOARDING_FLAG = "wp.onboarding";

/**
 * Whether to show "Getting started". `flag` is what was decided last time; without one,
 * someone who already has priorities and logs is not new and never sees it.
 */
export function onboardingStatus(flag: string | null, steps: OnboardingSteps): "active" | "done" {
  if (flag === "done") return "done";
  const knowsTheApp = steps.hasPriority && steps.hasLog;
  if (flag === null) return knowsTheApp ? "done" : "active";
  return knowsTheApp && steps.hasEndedDay ? "done" : "active";
}
