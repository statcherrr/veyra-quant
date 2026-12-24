"use client";
export const ONBOARDING_KEY = "veyra:onboarding-completed:v1";
export function completeOnboardingStep(stepId: string) {
  if (typeof window === "undefined") return;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(ONBOARDING_KEY) ?? "[]");
    const current = Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
    if (current.includes(stepId)) return;
    window.localStorage.setItem(ONBOARDING_KEY, JSON.stringify([...current, stepId]));
    window.dispatchEvent(new CustomEvent("veyra:onboarding-updated"));
  } catch { /* Onboarding must never interrupt research workflows. */ }
}
