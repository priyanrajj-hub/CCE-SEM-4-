import { z } from "zod";

const ALLOWED_AMRITA_DOMAINS = [
  "ch.students.amrita.edu",
  "students.amrita.edu",
  "amrita.edu",
  "cb.students.amrita.edu",
  "am.students.amrita.edu",
  "bl.students.amrita.edu",
] as const;

export const CollegeEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.");

export interface EmailVerificationInfo {
  valid: boolean;
  normalizedEmail: string;
  domain: string;
  isAmritaDomain: boolean;
  inferredCampus: "Chennai" | "Coimbatore" | "Amritapuri" | "Bengaluru" | "Amrita" | null;
  inferredRollHint: string | null;
  reason?: string;
}

/**
 * Validates that a sign-in email belongs to an official Amrita Vishwa Vidyapeetham domain.
 * Note: Email verification proves student identity for app login & classmate matching ONLY —
 * it cannot and does not fetch attendance from students.amrita.edu (which has no public student API).
 */
export function verifyCollegeEmailFormat(rawEmail: string): EmailVerificationInfo {
  const parsed = CollegeEmailSchema.safeParse(rawEmail);
  if (!parsed.success) {
    return {
      valid: false,
      normalizedEmail: rawEmail.trim().toLowerCase(),
      domain: "",
      isAmritaDomain: false,
      inferredCampus: null,
      inferredRollHint: null,
      reason: parsed.error.errors[0]?.message ?? "Invalid email format.",
    };
  }

  const normalized = parsed.data;
  const [localPart, domain] = normalized.split("@");
  const isAmrita = ALLOWED_AMRITA_DOMAINS.some(
    (d) => domain === d || domain.endsWith(`.${d}`)
  );

  if (!isAmrita) {
    return {
      valid: false,
      normalizedEmail: normalized,
      domain,
      isAmritaDomain: false,
      inferredCampus: null,
      inferredRollHint: null,
      reason: "Use your Amrita college email (e.g., rollno@ch.students.amrita.edu or name@amrita.edu).",
    };
  }

  const inferredCampus: EmailVerificationInfo["inferredCampus"] = domain.startsWith("ch.")
    ? "Chennai"
    : domain.startsWith("cb.")
    ? "Coimbatore"
    : domain.startsWith("am.")
    ? "Amritapuri"
    : domain.startsWith("bl.")
    ? "Bengaluru"
    : "Amrita";

  const rollMatch = localPart.match(/(?:ch\.en\.u\d[a-z]{3}\d{5})/i);
  return {
    valid: true,
    normalizedEmail: normalized,
    domain,
    isAmritaDomain: true,
    inferredCampus,
    inferredRollHint: rollMatch ? rollMatch[0].toUpperCase() : null,
  };
}
