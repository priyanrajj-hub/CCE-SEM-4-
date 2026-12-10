import type { NextRequest } from "next/server";

/** Verify Origin/Host match on mutating requests when an Origin header is supplied. */
export function isAllowedSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // Non-browser clients / server-side calls
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

/** Strict validator for extension/bookmarklet AMR1 payloads before parsing. */
export function isValidAmr1Payload(payload: string): boolean {
  if (payload.length > 32_768) return false;
  return /^AMR1(?:\s+\d{4}-\d{2}-\d{2}#[1-8]=[PA]){1,500}$/.test(payload.trim());
}

/** Strip ASCII control chars (preserving newlines/tabs) from user text. */
export function sanitizeUserText(text: string): string {
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
}

/** Mask student name for classmate & shoulder-surfing privacy (e.g. "Arjun Kumar" -> "A•••• K••••"). */
export function maskName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "CCE Student";
  return trimmed
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 1) return word;
      if (word.length === 2) return `${word[0]}•`;
      return `${word[0]}${"•".repeat(Math.min(6, word.length - 1))}`;
    })
    .join(" ");
}

/** Mask roll number (e.g. "CH.EN.U4CCE25099" -> "CH.EN.••••••••99"). */
export function maskRollNo(rollNo: string): string {
  const trimmed = rollNo.trim().toUpperCase();
  if (!trimmed) return "Hidden";
  if (trimmed.length <= 4) return "•".repeat(trimmed.length);
  return `${trimmed.slice(0, 6)}${"•".repeat(Math.max(4, trimmed.length - 8))}${trimmed.slice(-2)}`;
}

/** Mask college email local part (e.g. "ch.en.u4cce25099@ch.students.amrita.edu" -> "ch••••99@ch.students.amrita.edu"). */
export function maskEmail(email: string): string {
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) return "Verified";
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx);
  if (local.length <= 4) return `${local[0] ?? "•"}•••${domain}`;
  return `${local.slice(0, 2)}••••${local.slice(-2)}${domain}`;
}
