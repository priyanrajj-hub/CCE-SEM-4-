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
