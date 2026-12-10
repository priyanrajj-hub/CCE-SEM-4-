"use client";

/** Trigger subtle Amrita crimson/gold/cyan confetti burst when respecting reduced-motion settings. */
export async function celebrate(): Promise<void> {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  try {
    const confetti = (await import("canvas-confetti")).default;
    confetti({
      particleCount: 55,
      spread: 68,
      origin: { y: 0.72 },
      colors: ["#a4123f", "#f59e0b", "#38bdf8", "#10b981"],
    });
  } catch {
    // Non-blocking decorative enhancement
  }
}
