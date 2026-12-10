import { toIstDateString } from "@/lib/seed/cce-sem4";

const WEEKDAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

const MONTHS: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

export interface ResolvedDateResult {
  isoDate: string;
  weekdayName: string;
  ambiguousNote?: string;
  alternativeDate?: string;
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T12:00:00+05:30`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return toIstDateString(dt);
}

function weekdayIndexOfIso(isoDate: string): number {
  const dt = new Date(`${isoDate}T12:00:00+05:30`);
  return dt.getUTCDay();
}

export function formatDisplayDate(isoDate: string): string {
  const idx = weekdayIndexOfIso(isoDate);
  const name = WEEKDAY_NAMES[idx];
  const cap = name.charAt(0).toUpperCase() + name.slice(1);
  return `${isoDate} (${cap})`;
}

/**
 * Resolve natural language date references strictly in Asia/Kolkata.
 * Resolves bare weekday names like "Friday" to the next Friday in IST,
 * and flags ambiguity if past vs future could be meant.
 */
export function resolveIstDateReference(
  phrase: string,
  now: Date = new Date()
): ResolvedDateResult | null {
  const today = toIstDateString(now);
  const clean = phrase.trim().toLowerCase();

  // Explicit YYYY-MM-DD
  const isoMatch = clean.match(/\b(202[67]-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const iso = isoMatch[1];
    const idx = weekdayIndexOfIso(iso);
    return { isoDate: iso, weekdayName: WEEKDAY_NAMES[idx] };
  }

  // "25 Dec", "30 Jan 2027", "18 Nov"
  const dmMatch = clean.match(
    /\b(\d{1,2})\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|september|oct|october|nov|november|dec|december)(?:\s+(202[67]))?\b/
  );
  if (dmMatch) {
    const dd = dmMatch[1].padStart(2, "0");
    const mm = MONTHS[dmMatch[2]];
    const yr = dmMatch[3] ?? (mm === "11" || mm === "12" ? "2026" : "2027");
    const iso = `${yr}-${mm}-${dd}`;
    const idx = weekdayIndexOfIso(iso);
    return { isoDate: iso, weekdayName: WEEKDAY_NAMES[idx] };
  }

  if (/\btoday\b/.test(clean)) {
    const idx = weekdayIndexOfIso(today);
    return { isoDate: today, weekdayName: WEEKDAY_NAMES[idx] };
  }
  if (/\btomorrow\b/.test(clean)) {
    const iso = addDaysIso(today, 1);
    const idx = weekdayIndexOfIso(iso);
    return { isoDate: iso, weekdayName: WEEKDAY_NAMES[idx] };
  }
  if (/\byesterday\b/.test(clean)) {
    const iso = addDaysIso(today, -1);
    const idx = weekdayIndexOfIso(iso);
    return { isoDate: iso, weekdayName: WEEKDAY_NAMES[idx] };
  }

  for (let targetIdx = 0; targetIdx < WEEKDAY_NAMES.length; targetIdx++) {
    const name = WEEKDAY_NAMES[targetIdx];
    const short = name.slice(0, 3);
    const re = new RegExp(`\\b(last|next|this)?\\s*(?:${name}|${short})\\b`, "i");
    const m = clean.match(re);
    if (!m) continue;

    const qualifier = m[1]?.toLowerCase();
    const todayIdx = weekdayIndexOfIso(today);

    if (qualifier === "last") {
      let diff = todayIdx - targetIdx;
      if (diff <= 0) diff += 7;
      const iso = addDaysIso(today, -diff);
      return { isoDate: iso, weekdayName: name };
    }

    // Default / "next" / "this": resolve to upcoming occurrence (if today is that day and "next" is explicit, +7; otherwise +0 or +delta)
    let ahead = (targetIdx - todayIdx + 7) % 7;
    if (ahead === 0 && qualifier === "next") {
      ahead = 7;
    } else if (ahead === 0 && !qualifier) {
      // If today is Friday and user says "absent on Friday", could mean today or next Friday; prefer today if upcoming classes, or clarify
      ahead = 0;
    }

    const nextIso = addDaysIso(today, ahead);
    let lastDiff = todayIdx - targetIdx;
    if (lastDiff <= 0) lastDiff += 7;
    const prevIso = addDaysIso(today, -lastDiff);

    if (!qualifier) {
      return {
        isoDate: nextIso,
        weekdayName: name,
        alternativeDate: prevIso,
        ambiguousNote: `Resolved "${name}" to upcoming ${formatDisplayDate(nextIso)} (IST). If you meant last ${name} (${prevIso}), please clarify.`,
      };
    }

    return { isoDate: nextIso, weekdayName: name };
  }

  return null;
}
